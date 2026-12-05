import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { inject } from "vitest";
import type { Database } from "@/lib/database.types";
import { inProcessMembershipClient, membershipStore } from "@/lib/signup/membership";
import { signBody } from "@/lib/signup/payment-signature";
import { PLANS, type MembershipMode, type PaymentEvent } from "@/lib/signup/types";
import type { WorkerDeps } from "@/lib/signup/worker";

// The local secrets from supabase/seed.sql.
export const WORKER_SECRET = "local-worker-secret";
export const MEMBERSHIP_SECRET = "local-membership-secret";
export const WEBHOOK_SECRET = "test-webhook-secret";

const NO_SESSION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

/** Server code with no visitor: only the public key, like the app's webhook and worker. */
export function systemDb() {
  const { url, anonKey } = inject("localStack");
  return createClient<Database>(url, anonKey, { auth: NO_SESSION }).schema("gym");
}

/** The webhook and worker, talking to the fake membership system in-process. */
export function deps(): WorkerDeps & { webhookSecret: string } {
  const db = systemDb();
  return {
    db,
    workerSecret: WORKER_SECRET,
    webhookSecret: WEBHOOK_SECRET,
    membership: inProcessMembershipClient(membershipStore(db, MEMBERSHIP_SECRET)),
  };
}

/** Operator access for test setup only (e.g. backdating). Never used by the app. */
export function operator() {
  const { url, serviceRoleKey } = inject("localStack");
  return createClient<Database>(url, serviceRoleKey, { auth: NO_SESSION }).schema("gym");
}

/** A visitor who has opened the demo: their own anonymous session and demo session. */
export async function newVisitor() {
  const { url, anonKey } = inject("localStack");
  const client = createClient<Database>(url, anonKey, { auth: NO_SESSION });
  const { error: signInError } = await client.auth.signInAnonymously({ options: { data: { app: "gym-signup" } } });
  if (signInError) throw signInError;
  const db = client.schema("gym");
  const { data, error } = await db.rpc("open_sandbox", { ip_hash: `test-${randomBytes(8).toString("hex")}`, daily_limit: 5 });
  if (error || !data) throw new Error(`open_sandbox: ${error?.message}`);
  return { db, sandboxId: data.id };
}

export async function setMode(visitor: Awaited<ReturnType<typeof newVisitor>>, mode: MembershipMode) {
  const { error } = await visitor.db.rpc("set_membership_mode", { mode });
  if (error) throw error;
}

export function paymentEvent(sandboxId: string, overrides: Partial<PaymentEvent> = {}): PaymentEvent {
  return {
    type: "payment.succeeded",
    paymentId: `pay_test_${randomBytes(8).toString("hex")}`,
    sandboxId,
    name: "Test Member",
    email: "test@example.com",
    plan: "standard",
    amountCents: PLANS.standard.weeklyCents,
    ...overrides,
  };
}

/** The webhook body and a valid signature for it. */
export function signed(event: PaymentEvent) {
  const body = JSON.stringify(event);
  return { body, signature: signBody(body, WEBHOOK_SECRET) };
}

export async function signupRow(id: string) {
  const { data, error } = await operator().from("signups").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

/** Makes a pending signup due for its next try now, instead of waiting minutes. */
export async function makeDue(id: string) {
  const { error } = await operator().from("signups").update({ next_attempt_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}

export async function alertsFor(signupId: string) {
  const { data, error } = await operator().from("alerts").select("*").eq("signup_id", signupId).order("id");
  if (error) throw error;
  return data;
}

export async function membersFor(sandboxId: string, ref: string) {
  const { data, error } = await operator().from("membership_members").select("*").eq("sandbox_id", sandboxId).eq("external_ref", ref);
  if (error) throw error;
  return data;
}
