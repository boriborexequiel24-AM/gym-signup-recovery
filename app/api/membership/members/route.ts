import { timingSafeEqual } from "node:crypto";
import { secrets } from "@/lib/config";
import { membershipStore, systemCreate, systemFind, type Reply } from "@/lib/signup/membership";
import { createSystemDb } from "@/lib/supabase";

// The FAKE membership system, standing in for the gym's real membership
// software (which in real life is a separate product we don't control). Each
// demo session can switch it up, down or flaky. Callers need its API key.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function store() {
  return membershipStore(createSystemDb(), secrets().membershipSecret);
}

function unauthorized(request: Request): Response | null {
  const given = Buffer.from(request.headers.get("x-api-key") ?? "");
  const expected = Buffer.from(secrets().membershipApiKey);
  if (given.length === expected.length && timingSafeEqual(given, expected)) return null;
  return Response.json({ error: "Invalid API key" }, { status: 401 });
}

function send(reply: Reply): Response {
  return Response.json(reply.body, { status: reply.status });
}

/** Find the member created for a signup: GET ?sandbox=<id>&ref=<signup id>. */
export async function GET(request: Request) {
  const denied = unauthorized(request);
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  const sandbox = params.get("sandbox") ?? "";
  const ref = params.get("ref") ?? "";
  if (!UUID.test(sandbox) || !UUID.test(ref)) return Response.json({ error: "Bad request" }, { status: 400 });
  return send(await systemFind(store(), sandbox, ref));
}

/** Create a member. Like real membership software, it does not check for duplicates. */
export async function POST(request: Request) {
  const denied = unauthorized(request);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const sandbox = typeof body?.sandbox === "string" ? body.sandbox : "";
  const externalRef = typeof body?.externalRef === "string" ? body.externalRef : "";
  const name = typeof body?.name === "string" ? body.name : "";
  const email = typeof body?.email === "string" ? body.email : "";
  const plan = typeof body?.plan === "string" ? body.plan : "";
  if (!UUID.test(sandbox) || !UUID.test(externalRef) || !name || !email || !plan) {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  return send(await systemCreate(store(), sandbox, { externalRef, name, email, plan }));
}
