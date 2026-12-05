import "server-only";
import { parseStripeSettings, type StripeSettings } from "@/lib/signup/stripe";

/** Reads a required setting from the environment. See .env.example. */
function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} must be set. See .env.example.`);
  return value;
}

export function supabaseConfig() {
  return { url: required("SUPABASE_URL"), anonKey: required("SUPABASE_ANON_KEY") };
}

/** Shared secrets. None of them is a Supabase admin key: each unlocks only a few database functions. */
export function secrets() {
  return {
    /** Lets the payment webhook and retry worker call their database functions. */
    workerSecret: required("WORKER_SECRET"),
    /** Signs simulated payment webhooks; Stripe's signing secret in production. */
    paymentWebhookSecret: required("PAYMENT_WEBHOOK_SECRET"),
    /** The API key callers send to the (fake) membership system. */
    membershipApiKey: required("MEMBERSHIP_API_KEY"),
    /** The fake membership system's own access to its storage. */
    membershipSecret: required("MEMBERSHIP_SECRET"),
    ipHashSalt: required("IP_HASH_SALT"),
  };
}

/** Stripe test-mode keys, or null when the demo uses its simulated payment. */
export function stripeSettings(): StripeSettings | null {
  return parseStripeSettings(process.env);
}

export function sessionsPerNetworkPerDay(): number {
  const parsed = Number(process.env.DEMO_SESSIONS_PER_IP_PER_DAY);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 5;
}
