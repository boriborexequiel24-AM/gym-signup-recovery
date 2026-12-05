import type { SignupEvent } from "@/lib/signup/types";

// The staff dashboard's reading of the membership system's health. There is no
// health endpoint to ask (most membership software has none), so it is worked
// out from what our own calls to it recorded: each attempt leaves one event.

export type MembershipCall = { id: number; at: string; result: "ok" | "failed" | "timeout" };

export type MembershipHealth =
  | { state: "unknown"; calls: MembershipCall[] }
  | { state: "ok"; calls: MembershipCall[]; lastOkAt: string }
  | { state: "failing"; calls: MembershipCall[]; failingSince: string; failuresInRow: number };

/** The event kinds that record a call to the membership system, and what each means. */
const CALL_KINDS: Record<string, (detail: string) => MembershipCall["result"]> = {
  member_created: () => "ok",
  duplicate_prevented: () => "ok",
  attempt_failed: (detail) => (detail.includes("timed out") ? "timeout" : "failed"),
  gave_up: (detail) => (detail.includes("timeout") ? "timeout" : "failed"),
};

/** `events` newest first, as the dashboard reads them. Keeps the last `keep` calls, oldest first. */
export function membershipHealth(events: Pick<SignupEvent, "id" | "kind" | "detail" | "created_at">[], keep = 12): MembershipHealth {
  const newestFirst: MembershipCall[] = [];
  for (const event of events) {
    const read = CALL_KINDS[event.kind];
    if (read) newestFirst.push({ id: event.id, at: event.created_at, result: read(event.detail) });
  }
  const calls = newestFirst.slice(0, keep).reverse();
  if (newestFirst.length === 0) return { state: "unknown", calls };
  if (newestFirst[0].result === "ok") return { state: "ok", calls, lastOkAt: newestFirst[0].at };

  let failuresInRow = 0;
  while (failuresInRow < newestFirst.length && newestFirst[failuresInRow].result !== "ok") failuresInRow++;
  return { state: "failing", calls, failingSince: newestFirst[failuresInRow - 1].at, failuresInRow };
}
