import "server-only";
import { secrets } from "@/lib/config";
import { httpMembershipClient } from "@/lib/signup/membership";
import type { WorkerDeps } from "@/lib/signup/worker";
import { createSystemDb } from "@/lib/supabase";

/** What the webhook and the retry worker need, talking to the membership system at `baseUrl`. */
export function workerDeps(baseUrl: string): WorkerDeps & { webhookSecret: string } {
  const s = secrets();
  return {
    db: createSystemDb(),
    workerSecret: s.workerSecret,
    webhookSecret: s.paymentWebhookSecret,
    membership: httpMembershipClient({ baseUrl, apiKey: s.membershipApiKey }),
  };
}
