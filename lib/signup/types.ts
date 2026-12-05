import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export type GymSupabaseClient = SupabaseClient<Database>;
export type GymDb = ReturnType<GymSupabaseClient["schema"]>;

export type Signup = Database["gym"]["Tables"]["signups"]["Row"];
export type SignupEvent = Database["gym"]["Tables"]["events"]["Row"];
export type Alert = Database["gym"]["Tables"]["alerts"]["Row"];
export type MembershipRecord = Database["gym"]["Tables"]["membership_members"]["Row"];
export type Checkout = Database["gym"]["Tables"]["checkouts"]["Row"];
export type OutboxEmail = Database["gym"]["Tables"]["outbox"]["Row"];
export type MembershipMode = "up" | "down" | "flaky";

/**
 * Sample weekly prices in Australian dollars, the same as the website's
 * Memberships section (public/index.html). The ids are fixed by the database's
 * check constraint; the labels are what members see.
 */
export const PLANS = {
  casual: { label: "No lock-in", inSentence: "no lock-in", weeklyCents: 2395, term: "No minimum term. Leave with 14 days' notice." },
  standard: { label: "6 months", inSentence: "6-month", weeklyCents: 1995, term: "6-month minimum. Bring a friend once a month." },
  annual: { label: "12 months", inSentence: "12-month", weeklyCents: 1695, term: "12-month minimum. Bring a friend any visit." },
} as const;
export type PlanId = keyof typeof PLANS;

export function isPlanId(value: string): value is PlanId {
  return Object.hasOwn(PLANS, value);
}

/** What the payment provider sends us when a payment succeeds (simulated here, Stripe in production). */
export type PaymentEvent = {
  type: "payment.succeeded";
  paymentId: string;
  sandboxId: string;
  name: string;
  email: string;
  plan: PlanId;
  amountCents: number;
};

export function formatAud(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
