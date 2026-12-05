"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { secrets, sessionsPerNetworkPerDay, stripeSettings } from "@/lib/config";
import { demoArea } from "@/lib/demo";
import { signBody } from "@/lib/signup/payment-signature";
import { checkoutSessionParams, stripeClient } from "@/lib/signup/stripe";
import { isPlanId, PLANS, type MembershipMode, type PaymentEvent } from "@/lib/signup/types";
import { createVisitorClient } from "@/lib/supabase";

/**
 * The visitor's private demo session. Opened on their first action (joining,
 * or flipping the membership system switch), within the daily limit per network.
 */
async function ensureSession() {
  const demo = demoArea(await createVisitorClient());
  const current = await demo.current();
  if (current) return { demo, session: current };
  const opened = await demo.open({ ip: await visitorIp(), salt: secrets().ipHashSalt, dailyLimit: sessionsPerNetworkPerDay() });
  if (opened === "limit_reached") return { demo, session: null };
  return { demo, session: opened };
}

const LIMIT_MESSAGE = "This network has opened the most demo sessions allowed today. Please come back tomorrow.";
const SIGNUP_LIMIT_MESSAGE = "This demo session has reached its signup limit. Open a new one tomorrow.";

/** The demo controls' switch: take the visitor's membership system up, down or flaky. */
export async function setMembershipMode(formData: FormData) {
  const mode = String(formData.get("mode"));
  if (mode !== "up" && mode !== "down" && mode !== "flaky") return;
  const { demo, session } = await ensureSession();
  if (!session) redirect("/join?limit=1");
  await demo.setMembershipMode(mode as MembershipMode);
  revalidatePath("/join", "layout");
  revalidatePath("/staff");
}

export type JoinState = { error?: string; values?: { name: string; email: string; plan: string } };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * "Continue to payment". The checkout is recorded first, which starts the
 * "finish joining" timer, then the payment page opens: Stripe's hosted
 * Checkout with test keys, otherwise our simulated payment page.
 */
export async function startJoin(_previous: JoinState, formData: FormData): Promise<JoinState> {
  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const plan = String(formData.get("plan") ?? "");
  const values = { name, email, plan };
  if (!name || name.length > 80) return { values, error: "Enter your name (up to 80 characters)." };
  if (!EMAIL.test(email) || email.length > 120) return { values, error: "Enter an email address, like sam@example.com." };
  if (!isPlanId(plan)) return { values, error: "Choose a membership." };

  const { demo, session } = await ensureSession();
  if (!session) return { values, error: LIMIT_MESSAGE };
  // Checked before any payment page opens, so nobody pays for a signup the demo would refuse.
  if ((await demo.signupCount()) >= 25) return { values, error: SIGNUP_LIMIT_MESSAGE };
  const amountCents = PLANS[plan].weeklyCents;

  const stripe = stripeSettings();
  if (stripe) {
    let checkoutUrl: string | null = null;
    let paymentRef: string | null = null;
    try {
      const checkout = await stripeClient(stripe).checkout.sessions.create(
        checkoutSessionParams({ sandboxId: session.id, name, email, plan, origin: await ownOrigin() }),
      );
      checkoutUrl = checkout.url;
      paymentRef = checkout.id;
    } catch (error) {
      console.error("Stripe Checkout session failed", error);
    }
    if (!checkoutUrl || !paymentRef) return { values, error: "We couldn't open the payment page. Please try again." };
    const started = await demo.startCheckout({ name, email, plan, amountCents, paymentRef });
    if (started === "limit_reached") return { values, error: SIGNUP_LIMIT_MESSAGE };
    redirect(checkoutUrl);
  }

  const started = await demo.startCheckout({
    name,
    email,
    plan,
    amountCents,
    paymentRef: `pay_sim_${randomBytes(12).toString("hex")}`,
  });
  if (started === "limit_reached") return { values, error: SIGNUP_LIMIT_MESSAGE };
  redirect(`/join/pay/${started.id}`);
}

/**
 * "Pay" on the simulated payment page. We send ourselves the signed "payment
 * succeeded" webhook, the way Stripe would, then show the welcome page.
 */
export async function payCheckout(formData: FormData) {
  const demo = demoArea(await createVisitorClient());
  if (!(await demo.current())) redirect("/join");
  const checkout = await demo.checkout(String(formData.get("checkoutId") ?? ""));
  if (!checkout || !isPlanId(checkout.plan)) redirect("/join");
  if (checkout.status !== "paid") {
    const result = await sendPaymentWebhook({
      type: "payment.succeeded",
      paymentId: checkout.payment_ref,
      sandboxId: checkout.sandbox_id,
      name: checkout.name,
      email: checkout.email,
      plan: checkout.plan,
      amountCents: PLANS[checkout.plan].weeklyCents,
    });
    if ("error" in result) redirect(`/join/pay/${checkout.id}?error=${result.code}`);
  }
  revalidatePath("/join", "layout");
  redirect(`/join/welcome?payment=${encodeURIComponent(checkout.payment_ref)}`);
}

/** Sends the same payment webhook again, as a provider does when it thinks a delivery failed. */
export async function replayWebhook(formData: FormData) {
  const demo = demoArea(await createVisitorClient());
  const session = await demo.current();
  if (!session) redirect("/join");
  const signup = await demo.signup(String(formData.get("signupId") ?? ""));
  if (!signup || !isPlanId(signup.plan)) return;
  await sendPaymentWebhook({
    type: "payment.succeeded",
    paymentId: signup.payment_id,
    sandboxId: session.id,
    name: signup.name,
    email: signup.email,
    plan: signup.plan,
    amountCents: signup.amount_cents,
  });
  revalidatePath("/staff");
}

async function sendPaymentWebhook(
  event: PaymentEvent,
): Promise<{ signupId: string } | { error: string; code: "limit" | "failed" }> {
  const body = JSON.stringify(event);
  const response = await fetch(`${await ownOrigin()}/api/webhooks/payment`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-payment-signature": signBody(body, secrets().paymentWebhookSecret) },
    body,
    cache: "no-store",
  });
  const result = (await response.json().catch(() => null)) as { signupId?: string; error?: string } | null;
  if (response.ok && result?.signupId) return { signupId: result.signupId };
  if (response.status === 429) return { error: SIGNUP_LIMIT_MESSAGE, code: "limit" };
  if (response.status === 409) redirect("/join");
  return { error: "Something went wrong recording the payment. Please try again.", code: "failed" };
}

/** This app's own address. APP_URL wins, so a forged Host header can't redirect the signed webhook. */
async function ownOrigin(): Promise<string> {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host");
  const proto = list.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** The visitor's address as the host reports it. Only a salted hash is stored. */
async function visitorIp(): Promise<string> {
  const list = await headers();
  return list.get("x-forwarded-for")?.split(",")[0]?.trim() || list.get("x-real-ip") || "unknown";
}
