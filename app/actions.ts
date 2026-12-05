"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { secrets, sessionsPerNetworkPerDay } from "@/lib/config";
import { demoArea } from "@/lib/demo";
import { signBody } from "@/lib/signup/payment-signature";
import { isPlanId, PLANS, type MembershipMode, type PaymentEvent } from "@/lib/signup/types";
import { createVisitorClient } from "@/lib/supabase";

export type OpenDemoState = { limitReached: boolean };

/** "Open the demo": an anonymous session and a private demo session, then the demo page. */
export async function openDemo(): Promise<OpenDemoState> {
  const demo = demoArea(await createVisitorClient());
  const opened = await demo.open({ ip: await visitorIp(), salt: secrets().ipHashSalt, dailyLimit: sessionsPerNetworkPerDay() });
  if (opened === "limit_reached") return { limitReached: true };
  redirect("/demo");
}

export async function setMembershipMode(formData: FormData) {
  const mode = String(formData.get("mode"));
  if (mode !== "up" && mode !== "down" && mode !== "flaky") return;
  const demo = demoArea(await createVisitorClient());
  if (!(await demo.current())) redirect("/");
  await demo.setMembershipMode(mode as MembershipMode);
  revalidatePath("/demo");
}

export type SignUpState = { error?: string; signupId?: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The member joins and pays. Payment is simulated: we make up a payment ID and
 * send ourselves the signed "payment succeeded" webhook, exactly as Stripe
 * would call the real endpoint.
 */
export async function signUp(_previous: SignUpState, formData: FormData): Promise<SignUpState> {
  const demo = demoArea(await createVisitorClient());
  const session = await demo.current();
  if (!session) redirect("/");

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const plan = String(formData.get("plan") ?? "");
  if (!name || name.length > 80) return { error: "Enter a name (up to 80 characters)." };
  if (!EMAIL.test(email) || email.length > 120) return { error: "Enter an email address, for example sam@example.com." };
  if (!isPlanId(plan)) return { error: "Choose a plan." };

  const event: PaymentEvent = {
    type: "payment.succeeded",
    paymentId: `pay_sim_${randomBytes(8).toString("hex")}`,
    sandboxId: session.id,
    name,
    email,
    plan,
    amountCents: PLANS[plan].weeklyCents,
  };
  const result = await sendPaymentWebhook(event);
  revalidatePath("/demo");
  if ("error" in result) return { error: result.error };
  return { signupId: result.signupId };
}

/** Sends the same payment webhook again, as a provider does when it thinks a delivery failed. */
export async function replayWebhook(formData: FormData) {
  const demo = demoArea(await createVisitorClient());
  const session = await demo.current();
  if (!session) redirect("/");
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
  revalidatePath("/demo");
}

async function sendPaymentWebhook(event: PaymentEvent): Promise<{ signupId: string } | { error: string }> {
  const body = JSON.stringify(event);
  const response = await fetch(`${await ownOrigin()}/api/webhooks/payment`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-payment-signature": signBody(body, secrets().paymentWebhookSecret) },
    body,
    cache: "no-store",
  });
  const result = (await response.json().catch(() => null)) as { signupId?: string; error?: string } | null;
  if (response.ok && result?.signupId) return { signupId: result.signupId };
  if (response.status === 429) return { error: "This demo session has reached its signup limit. Open a new one tomorrow." };
  if (response.status === 409) redirect("/");
  return { error: "Something went wrong recording the payment. Please try again." };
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
