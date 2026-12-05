import type { MembershipClient } from "./membership";
import { hasValidSignature } from "./payment-signature";
import { isPlanId, PLANS, type GymDb, type PaymentEvent, type Signup } from "./types";

// Everything that happens without a visitor: receiving the payment webhook and
// creating (or retrying) the member. It works only through the secret-checked
// database functions, never with an admin key.

export type WorkerDeps = { db: GymDb; workerSecret: string; membership: MembershipClient };

export type AttemptOutcome = "created" | "found_existing" | "unavailable" | "timeout" | "not_claimed";

/**
 * One attempt for a signup this worker has claimed. It ALWAYS checks the
 * membership system for an existing member first: if an earlier attempt
 * created the member but its reply was lost, this links that member instead of
 * creating a duplicate.
 */
export async function attemptClaimed(deps: WorkerDeps, signup: Signup): Promise<AttemptOutcome> {
  const { membership } = deps;

  const existing = await membership.findByRef(signup.sandbox_id, signup.id);
  if (!existing.ok) {
    await finish(deps, signup.id, existing.reason, { error: existing.error });
    return existing.reason;
  }
  if (existing.member) {
    await finish(deps, signup.id, "found_existing", existing.member);
    return "found_existing";
  }

  const created = await membership.create(signup.sandbox_id, {
    externalRef: signup.id,
    name: signup.name,
    email: signup.email,
    plan: signup.plan,
  });
  if (!created.ok) {
    await finish(deps, signup.id, created.reason, { error: created.error });
    return created.reason;
  }
  await finish(deps, signup.id, "created", created.member);
  return "created";
}

/** Tries one signup right now, unless it is finished or another worker holds it. */
export async function attemptNow(deps: WorkerDeps, signupId: string): Promise<AttemptOutcome> {
  const { data, error } = await deps.db.rpc("claim_signup", { secret: deps.workerSecret, p_signup_id: signupId });
  if (error) throw new Error(`claim_signup: ${error.message}`);
  const signup = data?.[0];
  if (!signup) return "not_claimed";
  return attemptClaimed(deps, signup);
}

/** The retry worker: every pending signup whose next try is due. */
export async function retryDue(deps: WorkerDeps, maxCount = 20) {
  const { data, error } = await deps.db.rpc("claim_due_signups", { secret: deps.workerSecret, max_count: maxCount });
  if (error) throw new Error(`claim_due_signups: ${error.message}`);
  const results: { signupId: string; outcome: AttemptOutcome }[] = [];
  for (const signup of data ?? []) {
    results.push({ signupId: signup.id, outcome: await attemptClaimed(deps, signup) });
  }
  return results;
}

async function finish(
  deps: WorkerDeps,
  signupId: string,
  outcome: Exclude<AttemptOutcome, "not_claimed">,
  details: { memberNumber?: string; doorCode?: string; error?: string },
) {
  const { error } = await deps.db.rpc("finish_attempt", {
    secret: deps.workerSecret,
    p_signup_id: signupId,
    p_outcome: outcome,
    p_member_number: details.memberNumber,
    p_door_code: details.doorCode,
    p_error: details.error,
  });
  if (error) throw new Error(`finish_attempt: ${error.message}`);
}

// ---------------------------------------------------------------------------
// Payment webhook
// ---------------------------------------------------------------------------

export type WebhookResult =
  | { status: 200; signupId: string; duplicate: boolean; outcome: AttemptOutcome | "already_recorded" }
  | { status: 400 | 401 | 409 | 429; error: string };

/**
 * Handles the simulated "payment succeeded" webhook, signed with a plain HMAC.
 * Stripe's webhook (lib/signup/stripe.ts) ends in the same recordPayment().
 */
export async function handlePaymentWebhook(
  deps: WorkerDeps & { webhookSecret: string },
  rawBody: string,
  signature: string | null,
): Promise<WebhookResult> {
  if (!hasValidSignature(rawBody, signature, deps.webhookSecret)) return { status: 401, error: "Invalid signature" };

  const event = parsePaymentEvent(rawBody);
  if (!event) return { status: 400, error: "Malformed payment event" };

  return recordPayment(deps, event);
}

/**
 * A verified payment. The signup is saved first, then the member is attempted
 * once straight away. If that fails, the payment is still safe and the retry
 * worker picks it up. The same payment ID arriving again is recorded once.
 */
export async function recordPayment(deps: WorkerDeps, event: PaymentEvent): Promise<WebhookResult> {
  const { data, error } = await deps.db.rpc("record_payment", {
    secret: deps.workerSecret,
    p_sandbox_id: event.sandboxId,
    p_payment_id: event.paymentId,
    p_name: event.name,
    p_email: event.email,
    p_plan: event.plan,
    p_amount_cents: event.amountCents,
  });
  if (error?.message === "no_sandbox") return { status: 409, error: "Demo session has expired" };
  if (error?.message === "signup_limit_reached") return { status: 429, error: "Signup limit reached for this demo session" };
  if (error) throw new Error(`record_payment: ${error.message}`);

  const row = data?.[0];
  if (!row) throw new Error("record_payment returned nothing");
  if (row.duplicate) return { status: 200, signupId: row.signup_id, duplicate: true, outcome: "already_recorded" };

  const outcome = await attemptNow(deps, row.signup_id);
  return { status: 200, signupId: row.signup_id, duplicate: false, outcome };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Simulated IDs (pay_...) and Stripe Checkout session IDs (cs_test_...). */
const PAYMENT_ID = /^(pay|cs)_[A-Za-z0-9_]{6,200}$/;

export function parsePaymentEvent(rawBody: string): PaymentEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(rawBody);
  } catch {
    return null;
  }
  return validatePaymentEvent(value);
}

/** Checks every field of a payment before anything is saved, whichever provider sent it. */
export function validatePaymentEvent(value: unknown): PaymentEvent | null {
  if (typeof value !== "object" || value === null) return null;
  const event = value as Record<string, unknown>;
  const name = typeof event.name === "string" ? event.name.trim() : "";
  const email = typeof event.email === "string" ? event.email.trim() : "";
  const plan = typeof event.plan === "string" ? event.plan : "";
  if (
    event.type !== "payment.succeeded" ||
    typeof event.paymentId !== "string" ||
    !PAYMENT_ID.test(event.paymentId) ||
    typeof event.sandboxId !== "string" ||
    !UUID.test(event.sandboxId) ||
    name.length < 1 ||
    name.length > 80 ||
    !EMAIL.test(email) ||
    email.length > 120 ||
    !isPlanId(plan) ||
    typeof event.amountCents !== "number" ||
    event.amountCents !== PLANS[plan].weeklyCents
  ) {
    return null;
  }
  return {
    type: "payment.succeeded",
    paymentId: event.paymentId,
    sandboxId: event.sandboxId,
    name,
    email,
    plan,
    amountCents: event.amountCents,
  };
}
