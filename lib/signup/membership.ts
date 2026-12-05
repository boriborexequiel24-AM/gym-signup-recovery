import type { GymDb, MembershipMode } from "./types";

// Two sides of the gym's membership software:
//  - the fake SYSTEM itself (used by the /api/membership route), which can be
//    switched up, down or flaky per visitor, and
//  - the CLIENT our worker uses to talk to it, which turns every reply into a
//    plain result: a member, nothing found, unavailable, or timed out.

export type MemberDetails = { memberNumber: string; doorCode: string };
export type NewMember = { externalRef: string; name: string; email: string; plan: string };

export type Failure = { ok: false; reason: "unavailable" | "timeout"; error: string };
export type FindResult = { ok: true; member: MemberDetails | null } | Failure;
export type CreateResult = { ok: true; member: MemberDetails } | Failure;

export interface MembershipClient {
  /** Looks for the member this signup already created, if any. */
  findByRef(sandboxId: string, externalRef: string): Promise<FindResult>;
  create(sandboxId: string, member: NewMember): Promise<CreateResult>;
}

/** An HTTP reply, as the fake system sends it and the client reads it. */
export type Reply = { status: number; body: unknown };

// ---------------------------------------------------------------------------
// The fake membership system
// ---------------------------------------------------------------------------

/** Where the fake system keeps its members: the database, behind its own secret. */
export function membershipStore(db: GymDb, secret: string) {
  return {
    async mode(sandboxId: string): Promise<MembershipMode> {
      const { data, error } = await db.rpc("membership_mode", { secret, p_sandbox_id: sandboxId });
      if (error) throw new Error(`membership_mode: ${error.message}`);
      return data as MembershipMode;
    },
    async find(sandboxId: string, externalRef: string): Promise<MemberDetails | null> {
      const { data, error } = await db.rpc("membership_find", { secret, p_sandbox_id: sandboxId, p_external_ref: externalRef });
      if (error) throw new Error(`membership_find: ${error.message}`);
      const row = data?.[0];
      return row ? { memberNumber: row.member_number, doorCode: row.door_code } : null;
    },
    async create(sandboxId: string, member: NewMember): Promise<MemberDetails> {
      const { data, error } = await db.rpc("membership_create", {
        secret,
        p_sandbox_id: sandboxId,
        p_external_ref: member.externalRef,
        p_name: member.name,
        p_email: member.email,
        p_plan: member.plan,
      });
      if (error || !data) throw new Error(`membership_create: ${error?.message ?? "no row"}`);
      return { memberNumber: data.member_number, doorCode: data.door_code };
    },
  };
}
export type MembershipStore = ReturnType<typeof membershipStore>;

const DOWN: Reply = { status: 503, body: { error: "Membership system unavailable" } };

/** GET: the member created for this signup, if there is one. Fails when the system is down. */
export async function systemFind(store: MembershipStore, sandboxId: string, externalRef: string): Promise<Reply> {
  if ((await store.mode(sandboxId)) === "down") return DOWN;
  const member = await store.find(sandboxId, externalRef);
  return member ? { status: 200, body: member } : { status: 404, body: { error: "Not found" } };
}

/**
 * POST: create a member. Down: refuses. Flaky: creates the member, then the
 * reply is lost (a gateway timeout), the hardest case for the caller.
 */
export async function systemCreate(store: MembershipStore, sandboxId: string, member: NewMember): Promise<Reply> {
  const mode = await store.mode(sandboxId);
  if (mode === "down") return DOWN;
  const created = await store.create(sandboxId, member);
  if (mode === "flaky") return { status: 504, body: { error: "Gateway timeout" } };
  return { status: 201, body: created };
}

// ---------------------------------------------------------------------------
// The client our worker uses
// ---------------------------------------------------------------------------

function toFailure(status: number): Failure {
  if (status === 504) return { ok: false, reason: "timeout", error: "timed out (504)" };
  return { ok: false, reason: "unavailable", error: `unavailable (${status})` };
}

export function readFind(reply: Reply): FindResult {
  if (reply.status === 200) return { ok: true, member: reply.body as MemberDetails };
  if (reply.status === 404) return { ok: true, member: null };
  return toFailure(reply.status);
}

export function readCreate(reply: Reply): CreateResult {
  if (reply.status === 200 || reply.status === 201) return { ok: true, member: reply.body as MemberDetails };
  return toFailure(reply.status);
}

/** Talks to the membership system over HTTP, as the real integration would. */
export function httpMembershipClient(options: {
  baseUrl: string;
  apiKey: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): MembershipClient {
  const { baseUrl, apiKey, timeoutMs = 8000, fetchImpl = fetch } = options;
  const url = `${baseUrl.replace(/\/$/, "")}/api/membership/members`;

  async function call(input: string, init: RequestInit): Promise<Reply | Failure> {
    try {
      const response = await fetchImpl(input, {
        ...init,
        headers: { "content-type": "application/json", "x-api-key": apiKey },
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
      const body = await response.json().catch(() => null);
      return { status: response.status, body };
    } catch (error) {
      if (error instanceof DOMException && error.name === "TimeoutError") {
        return { ok: false, reason: "timeout", error: `no reply within ${timeoutMs / 1000}s` };
      }
      return { ok: false, reason: "unavailable", error: "could not connect" };
    }
  }

  return {
    async findByRef(sandboxId, externalRef) {
      const params = new URLSearchParams({ sandbox: sandboxId, ref: externalRef });
      const reply = await call(`${url}?${params}`, { method: "GET" });
      return "ok" in reply ? reply : readFind(reply);
    },
    async create(sandboxId, member) {
      const reply = await call(url, { method: "POST", body: JSON.stringify({ sandbox: sandboxId, ...member }) });
      return "ok" in reply ? reply : readCreate(reply);
    },
  };
}

/** The same client without HTTP, for tests. */
export function inProcessMembershipClient(store: MembershipStore): MembershipClient {
  return {
    async findByRef(sandboxId, externalRef) {
      return readFind(await systemFind(store, sandboxId, externalRef));
    },
    async create(sandboxId, member) {
      return readCreate(await systemCreate(store, sandboxId, member));
    },
  };
}
