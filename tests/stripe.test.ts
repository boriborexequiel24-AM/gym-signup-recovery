import { randomBytes, randomUUID } from "node:crypto";
import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { checkoutSessionParams, handleStripeWebhook, parseStripeSettings, type StripeWebhookDeps } from "@/lib/signup/stripe";
import { PLANS } from "@/lib/signup/types";
import { alertsFor, deps, membersFor, newVisitor, operator, setMode, signupRow } from "./support/helpers";

// Stripe's SDK signs and checks webhooks offline, so these tests need no
// Stripe account or network: they sign events the way Stripe does.
const STRIPE_WEBHOOK_SECRET = "whsec_test_secret";
const stripe = new Stripe("sk_test_not_used_offline");

function stripeDeps(): StripeWebhookDeps {
  return { ...deps(), stripe, stripeWebhookSecret: STRIPE_WEBHOOK_SECRET };
}

/** A completed, paid Checkout session for the Standard plan, as Stripe sends it. */
function checkoutSession(sandboxId: string, overrides: Record<string, unknown> = {}) {
  return {
    id: `cs_test_${randomBytes(24).toString("hex")}`,
    object: "checkout.session",
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    currency: "aud",
    amount_total: PLANS.standard.weeklyCents,
    client_reference_id: sandboxId,
    customer_email: "stripe.member@example.com",
    customer_details: { email: "stripe.member@example.com" },
    metadata: { sandbox_id: sandboxId, plan: "standard", member_name: "Stripe Member" },
    ...overrides,
  };
}

function stripeEvent(type: string, session: object) {
  return { id: `evt_${randomBytes(12).toString("hex")}`, object: "event", type, data: { object: session } };
}

function signedStripe(event: object) {
  const body = JSON.stringify(event);
  return { body, signature: stripe.webhooks.generateTestHeaderString({ payload: body, secret: STRIPE_WEBHOOK_SECRET }) };
}

describe("Stripe settings", () => {
  it("falls back to the simulated payment when no Stripe keys are set", () => {
    expect(parseStripeSettings({})).toBeNull();
  });

  it("refuses half a setup, live keys, and a malformed webhook secret", () => {
    expect(() => parseStripeSettings({ STRIPE_SECRET_KEY: "sk_test_abc" })).toThrow(/both/);
    expect(() => parseStripeSettings({ STRIPE_SECRET_KEY: "sk_live_abc", STRIPE_WEBHOOK_SECRET: "whsec_abc" })).toThrow(/test-mode/);
    expect(() => parseStripeSettings({ STRIPE_SECRET_KEY: "sk_test_abc", STRIPE_WEBHOOK_SECRET: "abc" })).toThrow(/whsec_/);
    expect(parseStripeSettings({ STRIPE_SECRET_KEY: " sk_test_abc ", STRIPE_WEBHOOK_SECRET: "whsec_abc" })).toEqual({
      secretKey: "sk_test_abc",
      webhookSecret: "whsec_abc",
    });
  });
});

describe("Stripe Checkout page", () => {
  it("charges the plan's price in AUD and carries the visitor's session to the webhook", () => {
    const now = new Date("2026-12-05T10:00:00Z");
    const params = checkoutSessionParams({
      sandboxId: "11111111-1111-4111-8111-111111111111",
      name: "Sam Taylor",
      email: "sam@example.com",
      plan: "annual",
      origin: "https://demo.example",
      now,
    });

    expect(params.mode).toBe("payment");
    expect(params.customer_email).toBe("sam@example.com");
    expect(params.line_items?.[0].price_data).toMatchObject({ currency: "aud", unit_amount: PLANS.annual.weeklyCents });
    expect(params.metadata).toEqual({
      sandbox_id: "11111111-1111-4111-8111-111111111111",
      plan: "annual",
      member_name: "Sam Taylor",
    });
    // Stripe refuses an expiry sooner than 30 minutes.
    expect(params.expires_at! - now.getTime() / 1000).toBeGreaterThanOrEqual(30 * 60);
    expect(params.success_url).toBe("https://demo.example/join/welcome?payment={CHECKOUT_SESSION_ID}");
    expect(params.cancel_url).toBe("https://demo.example/join?checkout=cancelled");
  });
});

describe("Stripe webhook", () => {
  it("rejects an event without Stripe's signature", async () => {
    const visitor = await newVisitor();
    const { body } = signedStripe(stripeEvent("checkout.session.completed", checkoutSession(visitor.sandboxId)));
    const result = await handleStripeWebhook(stripeDeps(), body, "t=1,v1=forged");
    expect(result.status).toBe(401);
  });

  it("records a paid Checkout session and creates the member", async () => {
    const visitor = await newVisitor();
    const session = checkoutSession(visitor.sandboxId);
    const { body, signature } = signedStripe(stripeEvent("checkout.session.completed", session));

    const result = await handleStripeWebhook(stripeDeps(), body, signature);

    expect(result).toMatchObject({ status: 200, duplicate: false, outcome: "created" });
    if (!("signupId" in result)) throw new Error("unreachable");
    const signup = await signupRow(result.signupId);
    expect(signup).toMatchObject({
      status: "complete",
      payment_id: session.id,
      name: "Stripe Member",
      email: "stripe.member@example.com",
      plan: "standard",
      amount_cents: PLANS.standard.weeklyCents,
    });
  });

  it("records the payment once when Stripe delivers the same event again, even at the same moment", async () => {
    const visitor = await newVisitor();
    const session = checkoutSession(visitor.sandboxId);
    const { body, signature } = signedStripe(stripeEvent("checkout.session.completed", session));

    const results = await Promise.all([1, 2, 3].map(() => handleStripeWebhook(stripeDeps(), body, signature)));
    const again = await handleStripeWebhook(stripeDeps(), body, signature);

    const ids = new Set([...results, again].map((r) => ("signupId" in r ? r.signupId : null)));
    expect(ids.size).toBe(1);
    expect(again).toMatchObject({ status: 200, duplicate: true });
    const { data } = await operator().from("signups").select("id").eq("payment_id", session.id);
    expect(data).toHaveLength(1);
    expect(await membersFor(visitor.sandboxId, [...ids][0]!)).toHaveLength(1);
  });

  it("keeps a Stripe payment safe when the membership system is down", async () => {
    const visitor = await newVisitor();
    await setMode(visitor, "down");
    const { body, signature } = signedStripe(stripeEvent("checkout.session.completed", checkoutSession(visitor.sandboxId)));

    const result = await handleStripeWebhook(stripeDeps(), body, signature);

    expect(result).toMatchObject({ status: 200, outcome: "unavailable" });
    if (!("signupId" in result)) throw new Error("unreachable");
    const signup = await signupRow(result.signupId);
    expect(signup.status).toBe("pending");
    expect(signup.temp_pass).toMatch(/^WB-\d{4}$/);
    expect((await alertsFor(signup.id)).map((a) => a.kind)).toEqual(["membership_unavailable"]);
  });

  it("ignores sessions that aren't paid yet, and events it doesn't handle", async () => {
    const visitor = await newVisitor();
    const unpaid = signedStripe(
      stripeEvent("checkout.session.completed", checkoutSession(visitor.sandboxId, { payment_status: "unpaid" })),
    );
    const expired = signedStripe(
      stripeEvent("checkout.session.expired", checkoutSession(visitor.sandboxId, { status: "expired", payment_status: "unpaid" })),
    );

    expect(await handleStripeWebhook(stripeDeps(), unpaid.body, unpaid.signature)).toEqual({
      status: 200,
      ignored: "payment_status unpaid",
    });
    // An expired page with no checkout of ours: acknowledged, nothing saved.
    expect(await handleStripeWebhook(stripeDeps(), expired.body, expired.signature)).toEqual({
      status: 200,
      expired: false,
    });
    const { data } = await operator().from("signups").select("id").eq("sandbox_id", visitor.sandboxId);
    expect(data).toEqual([]);
  });

  it("refuses a session whose currency or amount doesn't match the plan", async () => {
    const visitor = await newVisitor();
    for (const overrides of [{ currency: "usd" }, { amount_total: 1 }, { metadata: { sandbox_id: visitor.sandboxId, plan: "gold" } }]) {
      const { body, signature } = signedStripe(
        stripeEvent("checkout.session.completed", checkoutSession(visitor.sandboxId, overrides)),
      );
      expect((await handleStripeWebhook(stripeDeps(), body, signature)).status).toBe(400);
    }
    const { data } = await operator().from("signups").select("id").eq("sandbox_id", visitor.sandboxId);
    expect(data).toEqual([]);
  });

  it("acknowledges a payment for an expired demo session, so Stripe stops retrying", async () => {
    const gone = randomUUID();
    const { body, signature } = signedStripe(stripeEvent("checkout.session.completed", checkoutSession(gone)));
    expect(await handleStripeWebhook(stripeDeps(), body, signature)).toEqual({
      status: 200,
      ignored: "Demo session has expired",
    });
  });
});
