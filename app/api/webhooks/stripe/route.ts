import { stripeSettings } from "@/lib/config";
import { handleStripeWebhook, stripeClient } from "@/lib/signup/stripe";
import { workerDeps } from "@/lib/worker-deps";

/**
 * Stripe calls this when a Checkout payment completes. It checks Stripe's
 * signature on the raw body, saves the signup, and replies quickly. Stripe
 * retries a delivery it thinks failed, and a repeat is recorded once.
 */
export async function POST(request: Request) {
  const settings = stripeSettings();
  if (!settings) return Response.json({ error: "Stripe isn't set up for this demo" }, { status: 404 });

  const rawBody = await request.text();
  const deps = {
    ...workerDeps(new URL(request.url).origin),
    stripe: stripeClient(settings),
    stripeWebhookSecret: settings.webhookSecret,
  };
  const result = await handleStripeWebhook(deps, rawBody, request.headers.get("stripe-signature"));
  return Response.json(result, { status: result.status });
}
