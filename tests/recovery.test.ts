import { describe, expect, it } from "vitest";
import { attemptNow, handlePaymentWebhook, retryDue } from "@/lib/signup/worker";
import {
  alertsFor,
  deps,
  makeDue,
  membersFor,
  newVisitor,
  operator,
  paymentEvent,
  setMode,
  signed,
  signupRow,
  systemDb,
  WORKER_SECRET,
} from "./support/helpers";

describe("payment webhook", () => {
  it("rejects a webhook without a valid signature", async () => {
    const visitor = await newVisitor();
    const { body } = signed(paymentEvent(visitor.sandboxId));
    const result = await handlePaymentWebhook(deps(), body, "00".repeat(32));
    expect(result.status).toBe(401);
  });

  it("creates the member straight away when the membership system is up", async () => {
    const visitor = await newVisitor();
    const { body, signature } = signed(paymentEvent(visitor.sandboxId));
    const result = await handlePaymentWebhook(deps(), body, signature);

    expect(result).toMatchObject({ status: 200, duplicate: false, outcome: "created" });
    if (result.status !== 200) throw new Error("unreachable");
    const signup = await signupRow(result.signupId);
    expect(signup.status).toBe("complete");
    expect(signup.member_number).toMatch(/^WB\d+$/);
    expect(await alertsFor(signup.id)).toEqual([]);
  });

  it("records a payment once, however many times the webhook arrives", async () => {
    const visitor = await newVisitor();
    const event = paymentEvent(visitor.sandboxId);
    const { body, signature } = signed(event);

    const results = await Promise.all([1, 2, 3].map(() => handlePaymentWebhook(deps(), body, signature)));
    const again = await handlePaymentWebhook(deps(), body, signature);

    const ids = new Set([...results, again].map((r) => (r.status === 200 ? r.signupId : null)));
    expect(ids.size).toBe(1);
    expect(again).toMatchObject({ status: 200, duplicate: true });

    const { data } = await operator().from("signups").select("id").eq("payment_id", event.paymentId);
    expect(data).toHaveLength(1);
    const [signupId] = ids;
    expect(await membersFor(visitor.sandboxId, signupId!)).toHaveLength(1);
  });
});

describe("membership system down", () => {
  it("keeps the signup, alerts once, and recovers on its own when the system is back", async () => {
    const visitor = await newVisitor();
    await setMode(visitor, "down");
    const { body, signature } = signed(paymentEvent(visitor.sandboxId, { name: "Ava Down" }));
    const result = await handlePaymentWebhook(deps(), body, signature);
    if (result.status !== 200) throw new Error(`webhook failed: ${result.status}`);
    expect(result.outcome).toBe("unavailable");

    let signup = await signupRow(result.signupId);
    expect(signup).toMatchObject({ status: "pending", attempts: 1 });
    expect(signup.temp_pass).toMatch(/^WB-\d{4}$/);
    expect(new Date(signup.next_attempt_at).getTime()).toBeGreaterThan(Date.now());

    // A second failed retry raises no second "unavailable" alert.
    await makeDue(signup.id);
    expect(await attemptNow(deps(), signup.id)).toBe("unavailable");
    let alerts = await alertsFor(signup.id);
    expect(alerts.map((a) => a.kind)).toEqual(["membership_unavailable"]);
    expect(alerts[0].level).toBe("warning");

    // Back up: the retry worker creates the member.
    await setMode(visitor, "up");
    await makeDue(signup.id);
    await retryDue(deps());
    signup = await signupRow(signup.id);
    expect(signup.status).toBe("complete");
    expect(await membersFor(visitor.sandboxId, signup.id)).toHaveLength(1);
    alerts = await alertsFor(signup.id);
    expect(alerts.map((a) => a.kind)).toEqual(["membership_unavailable", "recovered"]);
  });

  it("is not retried before its next try is due", async () => {
    const visitor = await newVisitor();
    await setMode(visitor, "down");
    const { body, signature } = signed(paymentEvent(visitor.sandboxId));
    const result = await handlePaymentWebhook(deps(), body, signature);
    if (result.status !== 200) throw new Error("webhook failed");

    const claimed = await retryDue(deps());
    expect(claimed.map((r) => r.signupId)).not.toContain(result.signupId);
    expect((await signupRow(result.signupId)).attempts).toBe(1);
  });

  it("raises one critical alert when a signup stays pending too long", async () => {
    const visitor = await newVisitor();
    await setMode(visitor, "down");
    const { body, signature } = signed(paymentEvent(visitor.sandboxId));
    const result = await handlePaymentWebhook(deps(), body, signature);
    if (result.status !== 200) throw new Error("webhook failed");
    await operator()
      .from("signups")
      .update({ created_at: new Date(Date.now() - 5 * 60_000).toISOString() })
      .eq("id", result.signupId);

    for (let run = 0; run < 2; run++) {
      const { error } = await operator().rpc("raise_stale_alerts");
      if (error) throw error;
    }
    const stale = (await alertsFor(result.signupId)).filter((a) => a.kind === "still_pending");
    expect(stale).toHaveLength(1);
    expect(stale[0].level).toBe("critical");
  });

  it("hands the signup to a person after 8 failed attempts", async () => {
    const visitor = await newVisitor();
    await setMode(visitor, "down");
    const { body, signature } = signed(paymentEvent(visitor.sandboxId));
    const result = await handlePaymentWebhook(deps(), body, signature);
    if (result.status !== 200) throw new Error("webhook failed");

    for (let attempt = 2; attempt <= 8; attempt++) {
      await makeDue(result.signupId);
      expect(await attemptNow(deps(), result.signupId)).toBe("unavailable");
    }
    const signup = await signupRow(result.signupId);
    expect(signup).toMatchObject({ status: "needs_attention", attempts: 8 });
    expect((await alertsFor(result.signupId)).map((a) => a.kind)).toContain("needs_attention");
    // Finished: no more retries.
    await makeDue(result.signupId);
    expect(await attemptNow(deps(), result.signupId)).toBe("not_claimed");
  });
});

describe("membership system flaky (member created, reply lost)", () => {
  it("checks first on the retry and links the existing member instead of creating a duplicate", async () => {
    const visitor = await newVisitor();
    await setMode(visitor, "flaky");
    const { body, signature } = signed(paymentEvent(visitor.sandboxId, { name: "Flo Flaky" }));
    const result = await handlePaymentWebhook(deps(), body, signature);
    if (result.status !== 200) throw new Error("webhook failed");
    expect(result.outcome).toBe("timeout");
    expect(await membersFor(visitor.sandboxId, result.signupId)).toHaveLength(1);
    expect((await signupRow(result.signupId)).status).toBe("pending");

    await makeDue(result.signupId);
    expect(await attemptNow(deps(), result.signupId)).toBe("found_existing");

    const signup = await signupRow(result.signupId);
    const members = await membersFor(visitor.sandboxId, result.signupId);
    expect(members).toHaveLength(1);
    expect(signup).toMatchObject({ status: "complete", member_number: members[0].member_number });
    expect((await alertsFor(result.signupId)).map((a) => a.kind)).toContain("duplicate_prevented");
  });
});

describe("safety", () => {
  it("lets only one worker work on a signup at a time", async () => {
    const visitor = await newVisitor();
    await setMode(visitor, "down");
    const { body, signature } = signed(paymentEvent(visitor.sandboxId));
    const result = await handlePaymentWebhook(deps(), body, signature);
    if (result.status !== 200) throw new Error("webhook failed");
    await makeDue(result.signupId);

    const claims = await Promise.all(
      [1, 2, 3].map(() => systemDb().rpc("claim_signup", { secret: WORKER_SECRET, p_signup_id: result.signupId })),
    );
    expect(claims.filter((c) => (c.data ?? []).length > 0)).toHaveLength(1);
  });

  it("refuses worker functions without the right secret", async () => {
    const visitor = await newVisitor();
    const { error } = await systemDb().rpc("record_payment", {
      secret: "wrong",
      p_sandbox_id: visitor.sandboxId,
      p_payment_id: "pay_test_wrongsecret",
      p_name: "X",
      p_email: "x@example.com",
      p_plan: "standard",
      p_amount_cents: 1800,
    });
    expect(error?.message).toBe("not_authorized");
  });

  it("keeps every visitor's signups and settings private", async () => {
    const a = await newVisitor();
    const b = await newVisitor();
    const { body, signature } = signed(paymentEvent(a.sandboxId));
    const result = await handlePaymentWebhook(deps(), body, signature);
    if (result.status !== 200) throw new Error("webhook failed");

    const own = await a.db.from("signups").select("id");
    const other = await b.db.from("signups").select("id");
    expect(own.data?.map((r) => r.id)).toContain(result.signupId);
    expect(other.data?.map((r) => r.id)).not.toContain(result.signupId);

    const settings = await b.db.from("settings" as never).select("*");
    expect(settings.data ?? []).toEqual([]);
  });
});
