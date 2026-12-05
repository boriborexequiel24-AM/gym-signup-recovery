import { randomBytes } from "node:crypto";
import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { handleStripeWebhook } from "@/lib/signup/stripe";
import { PLANS } from "@/lib/signup/types";
import { attemptNow, handlePaymentWebhook } from "@/lib/signup/worker";
import { deps, makeDue, newVisitor, operator, paymentEvent, setMode, signed, WORKER_SECRET } from "./support/helpers";

type Visitor = Awaited<ReturnType<typeof newVisitor>>;

/** The member presses "Continue to payment": a checkout with its reminder timer. */
async function startCheckout(visitor: Visitor, overrides: { paymentRef?: string; name?: string; email?: string } = {}) {
  const { data, error } = await visitor.db.rpc("start_checkout", {
    p_name: overrides.name ?? "Casey Checkout",
    p_email: overrides.email ?? "Casey@Example.com",
    p_plan: "standard",
    p_amount_cents: PLANS.standard.weeklyCents,
    p_payment_ref: overrides.paymentRef ?? `pay_test_${randomBytes(8).toString("hex")}`,
  });
  if (error || !data) throw new Error(`start_checkout: ${error?.message}`);
  return data;
}

/** Pays the checkout through the signed payment webhook, as the payment page does. */
async function pay(visitor: Visitor, paymentRef: string) {
  const event = paymentEvent(visitor.sandboxId, { paymentId: paymentRef, name: "Casey Checkout", email: "casey@example.com" });
  const { body, signature } = signed(event);
  const result = await handlePaymentWebhook(deps(), body, signature);
  if (result.status !== 200) throw new Error(`webhook: ${result.status}`);
  return result;
}

/** Moves the reminder's due time into the past, instead of waiting 2 minutes. */
async function makeFollowUpDue(checkoutId: string) {
  const { error } = await operator()
    .from("checkouts")
    .update({ follow_up_at: new Date(Date.now() - 1000).toISOString() })
    .eq("id", checkoutId);
  if (error) throw error;
}

/** The database job that runs every minute. */
async function runFollowUpJob() {
  const { error } = await operator().rpc("send_due_follow_ups");
  if (error) throw error;
}

async function emailsFor(sandboxId: string) {
  const { data, error } = await operator().from("outbox").select("*").eq("sandbox_id", sandboxId).order("id");
  if (error) throw error;
  return data;
}

async function eventKinds(sandboxId: string) {
  const { data, error } = await operator().from("events").select("kind").eq("sandbox_id", sandboxId).order("id");
  if (error) throw error;
  return data.map((e) => e.kind);
}

describe("unfinished signups", () => {
  it("sends one 'finish joining' email when a checkout stays unpaid past its timer", async () => {
    const visitor = await newVisitor();
    const checkout = await startCheckout(visitor);
    expect(checkout).toMatchObject({ status: "open", email: "casey@example.com", follow_up_sent_at: null });
    // The timer is 2 minutes in the demo.
    expect(new Date(checkout.follow_up_at).getTime() - new Date(checkout.created_at).getTime()).toBe(120_000);

    await runFollowUpJob();
    expect(await emailsFor(visitor.sandboxId)).toEqual([]); // Not due yet.

    await makeFollowUpDue(checkout.id);
    await Promise.all([runFollowUpJob(), runFollowUpJob()]);
    await runFollowUpJob();

    const emails = await emailsFor(visitor.sandboxId);
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({ kind: "finish_joining", to_email: "casey@example.com", checkout_id: checkout.id });
    expect(emails[0].body).toContain("$19.95");
  });

  it("cancels the reminder when the payment arrives first", async () => {
    const visitor = await newVisitor();
    const checkout = await startCheckout(visitor);
    await pay(visitor, checkout.payment_ref);

    await makeFollowUpDue(checkout.id);
    await runFollowUpJob();

    const kinds = (await emailsFor(visitor.sandboxId)).map((e) => e.kind);
    expect(kinds).toEqual(["welcome"]);
    expect(await eventKinds(visitor.sandboxId)).toContain("follow_up_cancelled");
    const { data } = await operator().from("checkouts").select("status").eq("id", checkout.id).single();
    expect(data?.status).toBe("paid");
  });

  it("still welcomes a member who pays after the reminder, and sends no more reminders", async () => {
    const visitor = await newVisitor();
    const checkout = await startCheckout(visitor);
    await makeFollowUpDue(checkout.id);
    await runFollowUpJob();
    await pay(visitor, checkout.payment_ref);
    await runFollowUpJob();

    const kinds = (await emailsFor(visitor.sandboxId)).map((e) => e.kind);
    expect(kinds).toEqual(["finish_joining", "welcome"]);
    expect(await eventKinds(visitor.sandboxId)).toContain("paid_after_follow_up");
  });

  it("sends no reminder to someone who left, came back and paid", async () => {
    const visitor = await newVisitor();
    const first = await startCheckout(visitor);
    const second = await startCheckout(visitor);
    await pay(visitor, second.payment_ref);

    await makeFollowUpDue(first.id);
    await makeFollowUpDue(second.id);
    await runFollowUpJob();

    expect((await emailsFor(visitor.sandboxId)).map((e) => e.kind)).toEqual(["welcome"]);
  });

  it("sends one reminder, not two, to someone who left the payment page twice", async () => {
    const visitor = await newVisitor();
    const first = await startCheckout(visitor);
    await makeFollowUpDue(first.id);
    const second = await startCheckout(visitor);
    await makeFollowUpDue(second.id);
    await runFollowUpJob();
    // Even after the newer one's reminder went out, the older one stays quiet.
    await runFollowUpJob();

    const emails = await emailsFor(visitor.sandboxId);
    expect(emails.map((e) => e.kind)).toEqual(["finish_joining"]);
    expect(emails[0].checkout_id).toBe(second.id);
  });

  it("keeps reminders apart for different people in the same session", async () => {
    const visitor = await newVisitor();
    const a = await startCheckout(visitor, { email: "a@example.com" });
    const b = await startCheckout(visitor, { email: "b@example.com" });
    await makeFollowUpDue(a.id);
    await makeFollowUpDue(b.id);
    await runFollowUpJob();
    expect((await emailsFor(visitor.sandboxId)).map((e) => e.to_email).sort()).toEqual(["a@example.com", "b@example.com"]);
  });

  it("refuses a checkout without a demo session or with a made-up payment ID", async () => {
    const visitor = await newVisitor();
    const { error } = await visitor.db.rpc("start_checkout", {
      p_name: "X",
      p_email: "x@example.com",
      p_plan: "standard",
      p_amount_cents: 1995,
      p_payment_ref: "'; drop table gym.signups; --",
    });
    expect(error?.message).toBe("invalid_payment_ref");

    const { error: noSession } = await deps().db.rpc("start_checkout", {
      p_name: "X",
      p_email: "x@example.com",
      p_plan: "standard",
      p_amount_cents: 1995,
      p_payment_ref: "pay_test_nosession",
    });
    expect(noSession).not.toBeNull();
  });

  it("doesn't let visitors run the reminder job or write emails themselves", async () => {
    const visitor = await newVisitor();
    const job = await visitor.db.rpc("send_due_follow_ups");
    expect(job.error).not.toBeNull();
    const insert = await visitor.db.from("outbox").insert({
      sandbox_id: visitor.sandboxId,
      kind: "welcome",
      to_email: "x@example.com",
      subject: "Fake",
      body: "Fake",
    });
    expect(insert.error).not.toBeNull();
  });
});

describe("Stripe's expiry, the backup", () => {
  const STRIPE_WEBHOOK_SECRET = "whsec_test_secret";
  const stripe = new Stripe("sk_test_not_used_offline");

  function expiredEvent(sessionId: string) {
    const body = JSON.stringify({
      id: `evt_${randomBytes(12).toString("hex")}`,
      object: "event",
      type: "checkout.session.expired",
      data: { object: { id: sessionId, object: "checkout.session", status: "expired", payment_status: "unpaid" } },
    });
    return { body, signature: stripe.webhooks.generateTestHeaderString({ payload: body, secret: STRIPE_WEBHOOK_SECRET }) };
  }

  it("sends the reminder when Stripe closes the page before our timer, and never twice", async () => {
    const visitor = await newVisitor();
    const sessionId = `cs_test_${randomBytes(24).toString("hex")}`;
    const checkout = await startCheckout(visitor, { paymentRef: sessionId });
    const stripeDeps = { ...deps(), stripe, stripeWebhookSecret: STRIPE_WEBHOOK_SECRET };

    const first = expiredEvent(sessionId);
    expect(await handleStripeWebhook(stripeDeps, first.body, first.signature)).toEqual({ status: 200, expired: true });
    const again = expiredEvent(sessionId);
    expect(await handleStripeWebhook(stripeDeps, again.body, again.signature)).toEqual({ status: 200, expired: false });

    await makeFollowUpDue(checkout.id);
    await runFollowUpJob();

    expect((await emailsFor(visitor.sandboxId)).map((e) => e.kind)).toEqual(["finish_joining"]);
  });

  it("stays quiet when Stripe expires a page the member already replaced and paid", async () => {
    const visitor = await newVisitor();
    const oldSession = `cs_test_${randomBytes(24).toString("hex")}`;
    await startCheckout(visitor, { paymentRef: oldSession });
    const second = await startCheckout(visitor);
    await pay(visitor, second.payment_ref);

    const stripeDeps = { ...deps(), stripe, stripeWebhookSecret: STRIPE_WEBHOOK_SECRET };
    const expired = expiredEvent(oldSession);
    expect(await handleStripeWebhook(stripeDeps, expired.body, expired.signature)).toEqual({ status: 200, expired: true });
    expect((await emailsFor(visitor.sandboxId)).map((e) => e.kind)).toEqual(["welcome"]);
  });

  it("refuses the expiry function without the worker secret", async () => {
    const { error } = await deps().db.rpc("expire_checkout", { secret: "wrong", p_payment_ref: "cs_test_whatever" });
    expect(error?.message).toBe("not_authorized");
    const { error: right } = await deps().db.rpc("expire_checkout", { secret: WORKER_SECRET, p_payment_ref: "cs_test_unknown1" });
    expect(right).toBeNull();
  });
});

describe("the member's emails", () => {
  it("sends one welcome email with the door code when the membership system is up", async () => {
    const visitor = await newVisitor();
    const { body, signature } = signed(paymentEvent(visitor.sandboxId, { name: "Uma Up" }));
    const result = await handlePaymentWebhook(deps(), body, signature);
    if (result.status !== 200) throw new Error("webhook failed");
    // A repeated webhook sends nothing new.
    await handlePaymentWebhook(deps(), body, signature);

    const emails = await emailsFor(visitor.sandboxId);
    expect(emails.map((e) => e.kind)).toEqual(["welcome"]);
    expect(emails[0].body).toMatch(/Member number: WB\d+/);
    expect(emails[0].body).toMatch(/Door code: \d{6}/);
  });

  it("sends a temporary pass during an outage, then the door code once it recovers", async () => {
    const visitor = await newVisitor();
    await setMode(visitor, "down");
    const { body, signature } = signed(paymentEvent(visitor.sandboxId, { name: "Dana Down" }));
    const result = await handlePaymentWebhook(deps(), body, signature);
    if (result.status !== 200) throw new Error("webhook failed");

    let emails = await emailsFor(visitor.sandboxId);
    expect(emails.map((e) => e.kind)).toEqual(["temporary_pass"]);
    expect(emails[0].body).toMatch(/Temporary pass: WB-\d{4}/);

    // A second failed try sends nothing new: the member already has their pass.
    await makeDue(result.signupId);
    expect(await attemptNow(deps(), result.signupId)).toBe("unavailable");
    expect(await emailsFor(visitor.sandboxId)).toHaveLength(1);

    await setMode(visitor, "up");
    await makeDue(result.signupId);
    expect(await attemptNow(deps(), result.signupId)).toBe("created");
    emails = await emailsFor(visitor.sandboxId);
    expect(emails.map((e) => e.kind)).toEqual(["temporary_pass", "access_details"]);
  });

  it("tells the member the team will be in touch when retries run out", async () => {
    const visitor = await newVisitor();
    await setMode(visitor, "down");
    const { body, signature } = signed(paymentEvent(visitor.sandboxId));
    const result = await handlePaymentWebhook(deps(), body, signature);
    if (result.status !== 200) throw new Error("webhook failed");
    for (let attempt = 2; attempt <= 8; attempt++) {
      await makeDue(result.signupId);
      await attemptNow(deps(), result.signupId);
    }
    expect((await emailsFor(visitor.sandboxId)).map((e) => e.kind)).toEqual(["temporary_pass", "team_follow_up"]);
  });

  it("shows each visitor only their own emails and checkouts", async () => {
    const a = await newVisitor();
    const b = await newVisitor();
    await startCheckout(a);
    const { body, signature } = signed(paymentEvent(a.sandboxId));
    await handlePaymentWebhook(deps(), body, signature);

    expect((await a.db.from("outbox").select("id")).data).toHaveLength(1);
    expect((await a.db.from("checkouts").select("id")).data).toHaveLength(1);
    expect((await b.db.from("outbox").select("id")).data).toEqual([]);
    expect((await b.db.from("checkouts").select("id")).data).toEqual([]);
  });
});
