import Stripe from "stripe";
import { PLANS, type PaymentEvent, type PlanId } from "./types";
import { recordPayment, validatePaymentEvent, type WebhookResult, type WorkerDeps } from "./worker";

// Stripe test mode: the member pays on Stripe's hosted Checkout page, so card
// details never touch this app. Stripe then calls our webhook, which ends in
// the same recordPayment() as the simulated payment: save first, then create.

export type StripeSettings = { secretKey: string; webhookSecret: string };

/**
 * Reads the Stripe keys. Both set: Stripe test mode. Neither set: the demo
 * falls back to its simulated payment. Live keys are refused, so this demo can
 * never take a real payment.
 */
export function parseStripeSettings(env: Record<string, string | undefined>): StripeSettings | null {
  const secretKey = env.STRIPE_SECRET_KEY?.trim();
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secretKey && !webhookSecret) return null;
  if (!secretKey || !webhookSecret) {
    throw new Error("Set both STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET, or neither. See .env.example.");
  }
  if (!/^(sk|rk)_test_/.test(secretKey)) {
    throw new Error("STRIPE_SECRET_KEY must be a test-mode key (sk_test_ or rk_test_). This demo never takes real payments.");
  }
  if (!webhookSecret.startsWith("whsec_")) throw new Error("STRIPE_WEBHOOK_SECRET must start with whsec_.");
  return { secretKey, webhookSecret };
}

export function stripeClient(settings: StripeSettings): Stripe {
  return new Stripe(settings.secretKey, { maxNetworkRetries: 2, timeout: 10_000 });
}

/**
 * Stripe won't let a Checkout page expire sooner than 30 minutes after it's
 * created. 31 leaves room for clock differences.
 */
const CHECKOUT_LIFETIME_SECONDS = 31 * 60;

/** The Checkout page for one signup. The visitor's session, plan and name travel in metadata. */
export function checkoutSessionParams(input: {
  sandboxId: string;
  name: string;
  email: string;
  plan: PlanId;
  origin: string;
  now?: Date;
}): Stripe.Checkout.SessionCreateParams {
  const plan = PLANS[input.plan];
  const metadata = { sandbox_id: input.sandboxId, plan: input.plan, member_name: input.name };
  const nowSeconds = Math.floor((input.now ?? new Date()).getTime() / 1000);
  return {
    // A one-off first week's payment. A real gym would bill a recurring
    // subscription; one-off payments stop a public demo piling up test
    // subscriptions that renew forever. The recovery logic is the same.
    mode: "payment",
    customer_email: input.email,
    client_reference_id: input.sandboxId,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "aud",
          unit_amount: plan.weeklyCents,
          product_data: { name: `Wattlebrook Fitness ${plan.label} membership, first week (demo)` },
        },
      },
    ],
    metadata,
    payment_intent_data: { metadata },
    expires_at: nowSeconds + CHECKOUT_LIFETIME_SECONDS,
    // Stripe fills in {CHECKOUT_SESSION_ID}: the welcome page finds the signup by it.
    success_url: `${input.origin}/join/welcome?payment={CHECKOUT_SESSION_ID}`,
    cancel_url: `${input.origin}/join?checkout=cancelled`,
  };
}

/** Turns a paid Checkout session into the payment we record, or null if anything doesn't add up. */
export function paymentFromCheckout(session: Stripe.Checkout.Session): PaymentEvent | null {
  if (session.currency !== "aud") return null;
  const metadata = session.metadata ?? {};
  return validatePaymentEvent({
    type: "payment.succeeded",
    paymentId: session.id,
    sandboxId: metadata.sandbox_id ?? session.client_reference_id,
    name: metadata.member_name,
    email: session.customer_details?.email ?? session.customer_email,
    plan: metadata.plan,
    amountCents: session.amount_total,
  });
}

export type StripeWebhookDeps = WorkerDeps & { stripe: Stripe; stripeWebhookSecret: string };

/** The same results as the simulated webhook, plus expired pages and events we acknowledge but don't act on. */
export type StripeWebhookResult = WebhookResult | { status: 200; ignored: string } | { status: 200; expired: boolean };

/**
 * Stripe's webhook. Stripe retries anything that isn't a 2xx for up to three
 * days, so a database error is left to fail (500) and Stripe delivers it again.
 * Things a retry can't fix are acknowledged with a 200 and the reason.
 */
export async function handleStripeWebhook(
  deps: StripeWebhookDeps,
  rawBody: string,
  signature: string | null,
): Promise<StripeWebhookResult> {
  let event: Stripe.Event;
  try {
    event = deps.stripe.webhooks.constructEvent(rawBody, signature ?? "", deps.stripeWebhookSecret);
  } catch {
    return { status: 401, error: "Invalid signature" };
  }

  // An unpaid payment page Stripe has closed: the backup for our own
  // "finish joining" timer, which usually fires first (Stripe's pages last 30
  // minutes at least).
  if (event.type === "checkout.session.expired") {
    const session = event.data.object as Stripe.Checkout.Session;
    const { data, error } = await deps.db.rpc("expire_checkout", { secret: deps.workerSecret, p_payment_ref: session.id });
    if (error) throw new Error(`expire_checkout: ${error.message}`);
    return { status: 200, expired: data === true };
  }

  // Cards are confirmed at once (completed + paid). Slower payment methods
  // arrive later as async_payment_succeeded.
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") {
    return { status: 200, ignored: event.type };
  }
  const session = event.data.object as Stripe.Checkout.Session;
  if (session.payment_status !== "paid") return { status: 200, ignored: `payment_status ${session.payment_status}` };

  const payment = paymentFromCheckout(session);
  if (!payment) return { status: 400, error: "Checkout session doesn't match a Wattlebrook signup" };

  const result = await recordPayment(deps, payment);
  // An expired demo session or a full one won't change on a retry.
  if (result.status === 409 || result.status === 429) return { status: 200, ignored: result.error };
  return result;
}
