import { describe, expect, it } from "vitest";
import { attemptNow, handlePaymentWebhook } from "@/lib/signup/worker";
import { membershipHealth } from "@/lib/staff";
import { deps, makeDue, newVisitor, paymentEvent, setMode, signed } from "./support/helpers";

type Visitor = Awaited<ReturnType<typeof newVisitor>>;

/** The visitor's events newest first, the way the staff dashboard reads them. */
async function events(visitor: Visitor) {
  const { data, error } = await visitor.db.from("events").select("*").order("id", { ascending: false });
  if (error) throw error;
  return data;
}

async function pay(visitor: Visitor) {
  const { body, signature } = signed(paymentEvent(visitor.sandboxId));
  const result = await handlePaymentWebhook(deps(), body, signature);
  if (result.status !== 200) throw new Error(`webhook: ${result.status}`);
  return result.signupId;
}

describe("the staff dashboard's membership system health", () => {
  it("knows nothing before the first call", async () => {
    const visitor = await newVisitor();
    expect(membershipHealth(await events(visitor))).toEqual({ state: "unknown", calls: [] });
  });

  it("reads an outage and its recovery from our own calls", async () => {
    const visitor = await newVisitor();
    await setMode(visitor, "down");
    const signupId = await pay(visitor);
    await makeDue(signupId);
    await attemptNow(deps(), signupId);

    const down = membershipHealth(await events(visitor));
    expect(down).toMatchObject({ state: "failing", failuresInRow: 2 });
    expect(down.calls.map((c) => c.result)).toEqual(["failed", "failed"]);

    await setMode(visitor, "up");
    await makeDue(signupId);
    await attemptNow(deps(), signupId);
    const up = membershipHealth(await events(visitor));
    expect(up.state).toBe("ok");
    expect(up.calls.map((c) => c.result)).toEqual(["failed", "failed", "ok"]);
  });

  it("tells a lost reply (timeout) apart from a refusal", async () => {
    const visitor = await newVisitor();
    await setMode(visitor, "flaky");
    const signupId = await pay(visitor);
    expect(membershipHealth(await events(visitor)).calls.map((c) => c.result)).toEqual(["timeout"]);

    await setMode(visitor, "up");
    await makeDue(signupId);
    await attemptNow(deps(), signupId);
    expect(membershipHealth(await events(visitor)).calls.map((c) => c.result)).toEqual(["timeout", "ok"]);
  });

  it("keeps only the most recent calls", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      id: 20 - i,
      kind: "attempt_failed",
      detail: "Attempt failed: unavailable (503).",
      created_at: new Date(Date.UTC(2026, 11, 5, 10, 20 - i)).toISOString(),
    }));
    const health = membershipHealth(many);
    expect(health.calls).toHaveLength(12);
    expect(health).toMatchObject({ state: "failing", failuresInRow: 20, failingSince: many[19].created_at });
  });
});
