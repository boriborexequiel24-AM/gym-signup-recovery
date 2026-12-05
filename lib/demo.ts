import "server-only";
import { createHash } from "node:crypto";
import type { GymSupabaseClient, MembershipMode, PlanId } from "@/lib/signup/types";

// The visitor's side: their private demo session and what they can see in it.
// Everything here runs as the visitor, so row-level security limits it to
// their own session's rows.

export type DemoSession = { id: string; expiresAt: Date; membershipMode: MembershipMode };

export function demoArea(supabase: GymSupabaseClient) {
  const db = supabase.schema("gym");

  async function signInAnonymously() {
    await supabase.auth.signOut({ scope: "local" });
    // Tagged so the cleanup job only ever removes this app's users from the shared project.
    const { error } = await supabase.auth.signInAnonymously({ options: { data: { app: "gym-signup" } } });
    if (error) throw error;
  }

  return {
    /** "Open the demo": an anonymous session plus a private demo session, within the daily limit. */
    async open(visitor: { ip: string; salt: string; dailyLimit: number }): Promise<DemoSession | "limit_reached"> {
      const { data: user } = await supabase.auth.getUser();
      if (!user.user) await signInAnonymously();

      const args = {
        ip_hash: createHash("sha256").update(`${visitor.salt}:${visitor.ip}`).digest("hex"),
        daily_limit: visitor.dailyLimit,
      };
      let { data, error } = await db.rpc("open_sandbox", args);
      if (error?.message === "sandbox_expired") {
        await signInAnonymously();
        ({ data, error } = await db.rpc("open_sandbox", args));
      }
      if (error?.message === "sandbox_limit_reached") return "limit_reached";
      if (error || !data) throw new Error(`open_sandbox: ${error?.message ?? "no row"}`);
      return toSession(data);
    },

    /** The visitor's live demo session, or null. */
    async current(): Promise<DemoSession | null> {
      const { data: claims } = await supabase.auth.getClaims();
      const userId = claims?.claims.sub;
      if (!userId) return null;
      const { data, error } = await db
        .from("sandboxes")
        .select("id, expires_at, membership_mode")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error(`sandboxes: ${error.message}`);
      if (!data || new Date(data.expires_at) <= new Date()) return null;
      return toSession(data);
    },

    async setMembershipMode(mode: MembershipMode) {
      const { error } = await db.rpc("set_membership_mode", { mode });
      if (error) throw new Error(`set_membership_mode: ${error.message}`);
    },

    /** Everything the staff dashboard shows, newest first. */
    async snapshot() {
      const [signups, events, alerts, members, checkouts] = await Promise.all([
        db.from("signups").select("*").order("created_at", { ascending: false }).limit(25),
        db.from("events").select("*").order("id", { ascending: false }).limit(60),
        db.from("alerts").select("*").order("id", { ascending: false }).limit(30),
        db.from("membership_members").select("*").order("created_at", { ascending: false }).limit(50),
        db.from("checkouts").select("*").order("created_at", { ascending: false }).limit(40),
      ]);
      for (const result of [signups, events, alerts, members, checkouts]) {
        if (result.error) throw new Error(result.error.message);
      }
      return {
        /** When this was read, so "2 min ago" and "in 45s" are worked out from one moment. */
        readAt: Date.now(),
        signups: signups.data ?? [],
        events: events.data ?? [],
        alerts: alerts.data ?? [],
        members: members.data ?? [],
        checkouts: checkouts.data ?? [],
      };
    },

    /** How many signups this demo session has made (the database caps it at 25). */
    async signupCount(): Promise<number> {
      const { count, error } = await db.from("signups").select("id", { count: "exact", head: true });
      if (error) throw new Error(`signups: ${error.message}`);
      return count ?? 0;
    },

    /**
     * The member pressed "Continue to payment": records the checkout and starts
     * the "finish joining" timer. `paymentRef` is the ID the payment webhook will carry.
     */
    async startCheckout(input: { name: string; email: string; plan: PlanId; amountCents: number; paymentRef: string }) {
      const { data, error } = await db.rpc("start_checkout", {
        p_name: input.name,
        p_email: input.email,
        p_plan: input.plan,
        p_amount_cents: input.amountCents,
        p_payment_ref: input.paymentRef,
      });
      if (error?.message === "checkout_limit_reached") return "limit_reached" as const;
      if (error || !data) throw new Error(`start_checkout: ${error?.message ?? "no row"}`);
      return data;
    },

    async checkout(id: string) {
      if (!UUID.test(id)) return null;
      const { data, error } = await db.from("checkouts").select("*").eq("id", id).maybeSingle();
      if (error) throw new Error(`checkouts: ${error.message}`);
      return data;
    },

    /** The signup a payment created, once its webhook has arrived. */
    async signupByPayment(paymentId: string) {
      const { data, error } = await db.from("signups").select("*").eq("payment_id", paymentId).maybeSingle();
      if (error) throw new Error(`signups: ${error.message}`);
      return data;
    },

    /** Every email this demo session would have sent, newest first. */
    async outbox() {
      const { data, error } = await db.from("outbox").select("*").order("id", { ascending: false }).limit(30);
      if (error) throw new Error(`outbox: ${error.message}`);
      return data ?? [];
    },

    async signup(id: string) {
      const { data, error } = await db.from("signups").select("*").eq("id", id).maybeSingle();
      if (error) throw new Error(`signups: ${error.message}`);
      return data;
    },
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toSession(row: { id: string; expires_at: string; membership_mode: string }): DemoSession {
  return { id: row.id, expiresAt: new Date(row.expires_at), membershipMode: row.membership_mode as MembershipMode };
}
