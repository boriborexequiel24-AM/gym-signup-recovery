import { handlePaymentWebhook } from "@/lib/signup/worker";
import { workerDeps } from "@/lib/worker-deps";

/**
 * The payment provider calls this when a payment succeeds. It must reply
 * quickly and be safe to call twice: providers retry webhooks they think failed.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const deps = workerDeps(new URL(request.url).origin);
  const result = await handlePaymentWebhook(deps, rawBody, request.headers.get("x-payment-signature"));
  return Response.json(result, { status: result.status });
}
