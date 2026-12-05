import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Info,
  OctagonAlert,
  Siren,
  type LucideIcon,
} from "lucide-react";
import { replayWebhook } from "@/app/actions";
import { Brand } from "@/components/brand";
import { AutoRefresh } from "@/components/demo/auto-refresh";
import { DevDataSwitch } from "@/components/dev/dev-data-switch";
import { DemoControls } from "@/components/join/demo-controls";
import { devDataset } from "@/lib/dev/dataset";
import type { DevDataset } from "@/lib/dev/datasets";
import { devStaffData } from "@/lib/dev/worst-case";
import { demoArea } from "@/lib/demo";
import { timeAgo, timeUntil } from "@/lib/format";
import { formatAud, isPlanId, PLANS, type Alert, type Checkout, type Signup, type SignupEvent } from "@/lib/signup/types";
import { membershipHealth, type MembershipHealth } from "@/lib/staff";
import { createVisitorClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const metadata = { title: "Staff dashboard | Wattlebrook Fitness" };

/** The activity log shows this many steps, with the rest behind "Show older steps". */
const LOG_SHOWN = 12;

const STATUS: Record<string, { label: string; icon: LucideIcon; style: string }> = {
  complete: { label: "Complete", icon: CheckCircle2, style: "bg-ok-soft text-ok" },
  pending: { label: "Waiting to retry", icon: Clock, style: "bg-pending-soft text-pending" },
  needs_attention: { label: "Needs a person", icon: OctagonAlert, style: "bg-critical-soft text-critical" },
};

/** The wash a signup row gets when it changes to this status (globals.css, .m-changed). */
const FLASH: Record<string, string> = {
  complete: "var(--ok-soft)",
  pending: "var(--pending-soft)",
  needs_attention: "var(--critical-soft)",
};

const ALERT_LOOK: Record<string, { label: string; icon: LucideIcon; style: string }> = {
  info: { label: "Info", icon: Info, style: "border-info/30 bg-info-soft text-info" },
  warning: { label: "Warning", icon: AlertTriangle, style: "border-warning/30 bg-warning-soft text-warning" },
  critical: { label: "Critical", icon: Siren, style: "border-critical/30 bg-critical-soft text-critical" },
};

/**
 * What the gym's team would watch: every online signup, its retries, the
 * membership system's health, and who needs a person. Each visitor sees only
 * their own demo session (row-level security), so there is no login.
 */
export default async function StaffPage() {
  const demo = demoArea(await createVisitorClient());
  const session = await demo.current();
  const dataset = await devDataset();

  if (!session) {
    return (
      <Frame>
        <div className="mx-auto grid max-w-xl gap-4 py-16 text-center">
          <h1 className="font-heading text-[40px] leading-tight tracking-tight">Staff dashboard</h1>
          <p className="text-[17px] text-muted-foreground">
            Nothing to show yet. This dashboard shows the signups from your own demo session. Join as a new member
            first, or take the membership system down in the demo controls and then join.
          </p>
          <Link
            href="/join"
            className="mx-auto inline-flex min-h-12 items-center gap-2 bg-primary px-5 text-[16px] font-medium text-primary-foreground transition-[background-color,scale] duration-100 ease-out hover:bg-primary-hover active:scale-[0.98]"
          >
            Open the join page <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </Frame>
    );
  }

  const { signups, events, alerts, members, checkouts, readAt: now } = await readDashboard(demo, dataset);
  const health = membershipHealth(events);
  const pending = signups.filter((s) => s.status === "pending");
  const stuck = signups.filter((s) => s.status === "needs_attention");
  const unpaid = checkouts.filter((c) => c.status === "open" && !replacedBy(c, checkouts));
  const refCounts = new Map<string, number>();
  for (const member of members) refCounts.set(member.external_ref, (refCounts.get(member.external_ref) ?? 0) + 1);
  const duplicates = [...refCounts.values()].filter((count) => count > 1).length;
  const isDuplicate = (ref: string) => (refCounts.get(ref) ?? 0) > 1;
  const hoursLeft = Math.max(1, Math.ceil((session.expiresAt.getTime() - now) / 3_600_000));

  return (
    <Frame live sessionNote={`Live · your session resets in ${hoursLeft} h`}>
      <AutoRefresh />
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h1 className="font-heading text-[36px] leading-tight tracking-tight md:text-[44px]">Online signups</h1>
          <p className="mt-1 text-[16px] text-muted-foreground">
            Every paid signup, what the membership system did with it, and anyone who needs a person.
          </p>
        </div>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-px border border-border bg-border sm:grid-cols-5">
        <Tile label="Paid signups" value={signups.length} />
        <Tile label="Waiting to retry" value={pending.length} tone={pending.length ? "pending" : undefined} />
        <Tile label="Need a person" value={stuck.length} tone={stuck.length ? "critical" : undefined} />
        <Tile label="Started, not paid" value={unpaid.length} tone={unpaid.length ? "warning" : undefined} />
        <Tile label="Duplicate members" value={duplicates} tone={duplicates ? "critical" : "ok"} />
      </dl>

      {stuck.length > 0 && (
        <section aria-labelledby="action-h" className="m-arrive mt-6 border-l-2 border-critical bg-critical-soft px-5 py-4">
          <h2 id="action-h" className="flex items-center gap-2 font-heading text-[22px] text-critical">
            <OctagonAlert className="size-5" aria-hidden /> Action needed
          </h2>
          <ul className="mt-2 grid grid-cols-1 gap-2 text-[15px]">
            {stuck.map((signup) => (
              <li key={signup.id} className="m-arrive min-w-0 wrap-anywhere">
                <span className="font-medium">{signup.name}</span> paid {formatAud(signup.amount_cents)}{" "}
                {timeAgo(signup.created_at, now)}, but the membership system refused {signup.attempts} tries. Create
                their membership by hand, then let them know. Their temporary pass{" "}
                <span className="font-medium whitespace-nowrap">{signup.temp_pass}</span> still works, and they have
                been told the team will be in touch today.
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="grid min-w-0 grid-cols-1 content-start gap-6 lg:col-span-8">
          <Panel
            title="Signups"
            subtitle="Saved before the membership system is called, one per payment. Retries run on their own: 1, 2, 4, then 8 minutes apart."
          >
            {signups.length === 0 ? (
              <Empty>No paid signups yet.</Empty>
            ) : (
              <ul>
                <li className="hidden grid-cols-[minmax(0,2fr)_auto_minmax(0,1fr)_auto] gap-4 border-b border-border pb-2 text-[13px] text-muted-foreground md:grid">
                  <span>Member</span>
                  <span>Status</span>
                  <span>Access</span>
                  <span className="sr-only">Actions</span>
                </li>
                {/* Keyed on the status too, so a row that changes state is new and washes in its colour. */}
                {signups.map((signup) => (
                  <SignupRow key={`${signup.id}:${signup.status}`} signup={signup} now={now} />
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            title="Checkouts started"
            subtitle="Every press of “Continue to payment”. An unpaid one gets one “finish joining” email after 2 minutes."
          >
            {checkouts.length === 0 ? (
              <Empty>No checkouts yet.</Empty>
            ) : (
              <ul>
                {checkouts.map((checkout) => {
                  const replaced = replacedBy(checkout, checkouts);
                  const state = `${checkout.status}:${checkout.follow_up_sent_at ? "sent" : "-"}:${replaced ?? "-"}`;
                  return <CheckoutRow key={`${checkout.id}:${state}`} checkout={checkout} replaced={replaced} now={now} />;
                })}
              </ul>
            )}
          </Panel>

          <Panel
            title="Membership system records"
            subtitle="What the gym's membership software holds. It doesn't block duplicates itself; we do."
          >
            {members.length === 0 ? (
              <Empty>No members created yet.</Empty>
            ) : (
              <ul className="grid grid-cols-1 text-[15px]">
                {members.map((member) => (
                  <li
                    key={member.id}
                    className="m-arrive flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-t border-border py-2 first:border-t-0 first:pt-0"
                  >
                    <span className="min-w-0 wrap-anywhere">
                      <span className="font-medium tabular-nums">{member.member_number}</span> · {member.name}
                      {isDuplicate(member.external_ref) && (
                        <span className="ml-2 inline-flex bg-critical-soft px-1.5 py-0.5 align-middle text-[12px] font-medium text-critical">
                          Duplicate
                        </span>
                      )}
                    </span>
                    <span className="text-[13px] text-muted-foreground tabular-nums">{timeAgo(member.created_at, now)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="grid min-w-0 grid-cols-1 content-start gap-6 lg:col-span-4">
          <HealthPanel health={health} now={now} />

          <Panel title="Alerts" subtitle="Warnings and critical alerts also go to the team's Slack through n8n.">
            {alerts.length === 0 ? (
              <Empty>No alerts. Take the membership system down and join to raise one.</Empty>
            ) : (
              <ul className="grid grid-cols-1 gap-2">
                {alerts.map((alert) => (
                  <AlertRow key={alert.id} alert={alert} now={now} />
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Activity log" subtitle="Every step, newest first.">
            {events.length === 0 ? (
              <Empty>Nothing yet.</Empty>
            ) : (
              <>
                <EventList events={events.slice(0, LOG_SHOWN)} now={now} />
                {events.length > LOG_SHOWN && (
                  <details className="m-accordion group mt-2 border-t border-border pt-2">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center text-[14px] font-medium underline decoration-border underline-offset-4 hover:decoration-foreground [&::-webkit-details-marker]:hidden">
                      <span className="group-open:hidden">Show {events.length - LOG_SHOWN} older steps</span>
                      <span className="hidden group-open:inline">Hide older steps</span>
                    </summary>
                    <EventList events={events.slice(LOG_SHOWN)} now={now} />
                  </details>
                )}
              </>
            )}
          </Panel>
        </div>
      </div>
    </Frame>
  );
}

/** The real data, or a development fixture when the dev data toggle asks for one. */
async function readDashboard(demo: ReturnType<typeof demoArea>, dataset: DevDataset) {
  return dataset === "demo" ? demo.snapshot() : devStaffData(dataset, Date.now());
}

/**
 * An unpaid checkout that the same person started again, or paid another way.
 * It gets no reminder of its own (the newest checkout carries the timer).
 */
function replacedBy(checkout: Checkout, all: Checkout[]): "again" | "paid" | null {
  if (checkout.status !== "open" || checkout.follow_up_sent_at) return null;
  const same = all.filter((o) => o.id !== checkout.id && o.email === checkout.email);
  if (same.some((o) => o.status === "paid")) return "paid";
  if (same.some((o) => o.created_at > checkout.created_at)) return "again";
  return null;
}

function EventList({ events, now }: { events: SignupEvent[]; now: number }) {
  return (
    <ol className="grid grid-cols-1 text-[14px]">
      {events.map((event) => (
        <li key={event.id} className="m-arrive grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2 border-t border-border py-2 first:border-t-0 first:pt-0">
          <span className="text-[13px] text-muted-foreground tabular-nums">{timeAgo(event.created_at, now)}</span>
          <span className="wrap-anywhere">{event.detail}</span>
        </li>
      ))}
    </ol>
  );
}

function Frame({
  children,
  live,
  sessionNote,
}: {
  children: React.ReactNode;
  live?: boolean;
  sessionNote?: string;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-border bg-card pt-[env(safe-area-inset-top,0px)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3">
          <Brand subtitle="Staff" />
          {sessionNote && (
            <p className="flex items-center gap-2 text-[14px] text-muted-foreground">
              {live && <span className="size-2 animate-pulse bg-ok" aria-hidden />}
              {sessionNote}
            </p>
          )}
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl grow px-5 pt-8 pb-28">{children}</main>
      <footer className="border-t border-border">
        <p className="mx-auto max-w-7xl px-5 pt-5 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] text-[14px] text-muted-foreground lg:pb-5">
          Wattlebrook Fitness is fictional. A real staff view sits behind a login; this demo shows each visitor only
          their own session instead. Built by{" "}
          <a href="https://workwithzeki.vercel.app" className="font-medium text-foreground underline underline-offset-4">
            Zeki
          </a>
          .
        </p>
      </footer>
      <DemoControls on="staff" />
      <DevDataSwitch />
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: number; tone?: "ok" | "pending" | "warning" | "critical" }) {
  const color = { ok: "text-ok", pending: "text-pending", warning: "text-warning", critical: "text-critical" };
  return (
    <div className="bg-card px-4 py-3 last:col-span-2 sm:last:col-span-1">
      <dt className="text-[14px] text-muted-foreground">{label}</dt>
      <dd className={`mt-0.5 font-heading text-[32px] leading-none tabular-nums transition-colors duration-300 ${tone ? color[tone] : ""}`}>
        <span key={value} className="m-tick">
          {value}
        </span>
      </dd>
    </div>
  );
}

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 border border-border bg-card p-5">
      <h2 className="font-heading text-[22px] leading-tight">{title}</h2>
      {subtitle && <p className="mt-1 mb-4 text-[14px] text-muted-foreground">{subtitle}</p>}
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-[15px] text-muted-foreground">{children}</p>;
}

function SignupRow({ signup, now }: { signup: Signup; now: number }) {
  const look = STATUS[signup.status] ?? { label: signup.status, icon: Info, style: "bg-raised" };
  const Icon = look.icon;
  const plan = isPlanId(signup.plan) ? PLANS[signup.plan].label : signup.plan;
  const tries = `${signup.attempts} ${signup.attempts === 1 ? "try" : "tries"}`;
  return (
    <li
      style={{ "--flash": FLASH[signup.status] } as React.CSSProperties}
      className="m-changed grid grid-cols-1 gap-x-4 gap-y-2 border-t border-border py-3 first:border-t-0 md:grid-cols-[minmax(0,2fr)_auto_minmax(0,1fr)_auto] md:items-start md:[&:nth-child(2)]:border-t-0"
    >
      <div className="min-w-0">
        <p className="font-medium wrap-anywhere">{signup.name}</p>
        <p className="text-[14px] wrap-anywhere text-muted-foreground">{signup.email}</p>
        <p className="text-[13px] text-muted-foreground">
          {plan} · {formatAud(signup.amount_cents)} · paid {timeAgo(signup.created_at, now)}
        </p>
      </div>
      <div className="min-w-0">
        <span className={`inline-flex items-center gap-1 px-2 py-1 text-[13px] font-medium whitespace-nowrap ${look.style}`}>
          <Icon className="size-3.5" aria-hidden />
          {look.label}
        </span>
        <p className="mt-1 text-[13px] text-muted-foreground tabular-nums">
          {tries}
          {signup.status === "pending" && ` · next ${timeUntil(signup.next_attempt_at, now)}`}
          {signup.status === "needs_attention" && " · stopped"}
        </p>
      </div>
      <div className="min-w-0 text-[14px]">
        {signup.status === "complete" ? (
          <>
            <p className="tabular-nums">
              <span className="text-muted-foreground">Member </span>
              {signup.member_number}
            </p>
            <p className="tabular-nums">
              <span className="text-muted-foreground">Door code </span>
              {signup.door_code}
            </p>
          </>
        ) : (
          <p>
            <span className="text-muted-foreground">Temporary pass </span>
            <span className="whitespace-nowrap">{signup.temp_pass}</span>
          </p>
        )}
      </div>
      <form action={replayWebhook}>
        <input type="hidden" name="signupId" value={signup.id} />
        <button
          aria-label={`Replay the payment webhook for ${signup.name}`}
          title="Sends the same payment again, as a provider does when it thinks a delivery failed"
          className="min-h-11 border border-border bg-background px-3 text-[14px] font-medium whitespace-nowrap transition-[border-color,scale] duration-100 ease-out hover:border-foreground active:scale-[0.97]"
        >
          Replay webhook
        </button>
      </form>
    </li>
  );
}

function CheckoutRow({ checkout, replaced, now }: { checkout: Checkout; replaced: "again" | "paid" | null; now: number }) {
  const plan = isPlanId(checkout.plan) ? PLANS[checkout.plan].label : checkout.plan;
  let state: { label: string; style: string; note: string; flash: string };
  if (replaced) {
    state = {
      label: replaced === "paid" ? "Paid on another" : "Started again",
      style: "bg-raised text-muted-foreground",
      flash: "var(--raised)",
      note: replaced === "paid" ? "They paid on a newer checkout, so no reminder" : "The newer checkout carries the reminder",
    };
  } else if (checkout.status === "paid") {
    state = {
      label: "Paid",
      style: "bg-ok-soft text-ok",
      flash: "var(--ok-soft)",
      note: checkout.follow_up_sent_at
        ? `Paid ${timeAgo(checkout.paid_at ?? checkout.created_at, now)}, after the reminder`
        : `Paid ${timeAgo(checkout.paid_at ?? checkout.created_at, now)}, no reminder needed`,
    };
  } else if (checkout.follow_up_sent_at) {
    state = {
      label: checkout.status === "expired" ? "Expired" : "Not paid",
      style: "bg-warning-soft text-warning",
      flash: "var(--warning-soft)",
      note: `“Finish joining” email sent ${timeAgo(checkout.follow_up_sent_at, now)}`,
    };
  } else {
    state = {
      label: "Not paid yet",
      style: "bg-pending-soft text-pending",
      flash: "var(--pending-soft)",
      note:
        timeUntil(checkout.follow_up_at, now) === "due now"
          ? "Reminder going out now"
          : `Reminder ${timeUntil(checkout.follow_up_at, now)} unless they pay`,
    };
  }
  return (
    <li
      style={{ "--flash": state.flash } as React.CSSProperties}
      className="m-changed grid grid-cols-1 gap-x-4 gap-y-1 border-t border-border py-3 first:border-t-0 first:pt-0 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1.4fr)]"
    >
      <div className="min-w-0">
        <p className="font-medium wrap-anywhere">{checkout.name}</p>
        <p className="text-[14px] wrap-anywhere text-muted-foreground">{checkout.email}</p>
        <p className="text-[13px] text-muted-foreground">
          {plan} · {formatAud(checkout.amount_cents)} · started {timeAgo(checkout.created_at, now)}
        </p>
      </div>
      <div className="min-w-0">
        <span className={`inline-flex px-2 py-1 text-[13px] font-medium whitespace-nowrap ${state.style}`}>{state.label}</span>
        <p className="mt-1 text-[13px] text-muted-foreground">{state.note}</p>
      </div>
    </li>
  );
}

function HealthPanel({ health, now }: { health: MembershipHealth; now: number }) {
  const RESULT = {
    ok: { label: "Answered", style: "bg-ok" },
    failed: { label: "Refused", style: "bg-critical" },
    timeout: { label: "No reply", style: "bg-warning" },
  } as const;
  return (
    <section aria-labelledby="health-h" className="min-w-0 border border-border bg-card p-5">
      <h2 id="health-h" className="font-heading text-[22px] leading-tight">
        Membership system
      </h2>
      <p className="mt-1 text-[14px] text-muted-foreground">Read from our own calls to it. It has no health check of its own.</p>

      <p
        role="status"
        className={`mt-4 flex items-center gap-2 font-heading text-[26px] leading-tight ${
          health.state === "ok" ? "text-ok" : health.state === "failing" ? "text-critical" : ""
        }`}
      >
        <span
          key={`dot-${health.state}`}
          className={`m-pop size-3 shrink-0 ${health.state === "ok" ? "bg-ok" : health.state === "failing" ? "bg-critical" : "bg-border"}`}
          aria-hidden
        />
        <span key={`text-${health.state}`} className="m-fade">
          {health.state === "ok" ? "Responding" : health.state === "failing" ? "Not responding" : "No calls yet"}
        </span>
      </p>
      <p className="mt-1 text-[15px]">
        {health.state === "ok" && `Last call answered ${timeAgo(health.lastOkAt, now)}.`}
        {health.state === "failing" &&
          `${health.failuresInRow} failed ${health.failuresInRow === 1 ? "call" : "calls"} in a row, since ${timeAgo(
            health.failingSince,
            now,
          )}. Signups wait safely and retry on their own.`}
        {health.state === "unknown" && "The first paid signup will show whether it answers."}
      </p>

      {health.calls.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-[13px] text-muted-foreground">Last {health.calls.length} calls, oldest first</p>
          <ol className="flex flex-wrap gap-1" aria-label="Recent calls to the membership system">
            {health.calls.map((call) => (
              <li key={call.id} className={`m-grow h-6 w-4 ${RESULT[call.result].style}`} title={`${RESULT[call.result].label}, ${timeAgo(call.at, now)}`}>
                <span className="sr-only">
                  {RESULT[call.result].label}, {timeAgo(call.at, now)}
                </span>
              </li>
            ))}
          </ol>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-foreground" aria-hidden>
            {Object.values(RESULT).map((r) => (
              <li key={r.label} className="flex items-center gap-1.5">
                <span className={`size-2.5 ${r.style}`} /> {r.label}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function AlertRow({ alert, now }: { alert: Alert; now: number }) {
  const look = ALERT_LOOK[alert.level] ?? ALERT_LOOK.info;
  const Icon = look.icon;
  return (
    <li className={`m-arrive flex gap-2.5 border px-3 py-2.5 text-[14px] ${look.style}`}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-0 grow wrap-anywhere">
        <span className="font-medium">{look.label}:</span> <span className="text-foreground">{alert.message}</span>
      </span>
      <span className="shrink-0 text-[13px] tabular-nums opacity-90">{timeAgo(alert.created_at, now)}</span>
    </li>
  );
}
