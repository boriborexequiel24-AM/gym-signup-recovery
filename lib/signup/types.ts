import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export type GymSupabaseClient = SupabaseClient<Database>;
export type GymDb = ReturnType<GymSupabaseClient["schema"]>;

export type Signup = Database["gym"]["Tables"]["signups"]["Row"];
export type SignupEvent = Database["gym"]["Tables"]["events"]["Row"];
export type Alert = Database["gym"]["Tables"]["alerts"]["Row"];
export type MembershipRecord = Database["gym"]["Tables"]["membership_members"]["Row"];
export type MembershipMode = "up" | "down" | "flaky";

/**
 * Sample weekly prices in Australian dollars, the same as the website's
 * Memberships section (public/index.html). The ids are fixed by the database's
 * check constraint; the labels are what members see.
 */
export const PLANS = {
  casual: { label: "No lock-in", weeklyCents: 2395 },
  standard: { label: "6 months", weeklyCents: 1995 },
  annual: { label: "12 months", weeklyCents: 1695 },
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
