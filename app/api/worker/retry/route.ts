import { timingSafeEqual } from "node:crypto";
import { retryDue } from "@/lib/signup/worker";
import { workerDeps } from "@/lib/worker-deps";

/**
 * The retry worker. A database job calls this every minute while any signup
 * is due for another try (see gym.kick_worker), with the worker secret.
 */
export async function POST(request: Request) {
  const deps = workerDeps(new URL(request.url).origin);
  if (!isAuthorized(request.headers.get("authorization"), deps.workerSecret)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const results = await retryDue(deps);
  return Response.json({ processed: results.length, results });
}

function isAuthorized(header: string | null, secret: string): boolean {
  const given = Buffer.from(header ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
