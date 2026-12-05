import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Info,
  OctagonAlert,
  Server,
  ServerCrash,
  Siren,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import { replayWebhook, setMembershipMode } from "@/app/actions";
import { Brand } from "@/components/brand";
import { AutoRefresh } from "@/components/demo/auto-refresh";
import { demoArea } from "@/lib/demo";
import { timeAgo, timeUntil } from "@/lib/format";
import { formatAud, PLANS, isPlanId, type Alert, type MembershipMode } from "@/lib/signup/types";
import { createVisitorClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const metadata = { title: "Behind the scenes | Wattlebrook Fitness" };

const MODES: { id: MembershipMode; label: string; icon: LucideIcon; text: string; on: string }[] = [
  {
    id: "up",
    label: "Up",
    icon: Server,
    text: "Working normally. New members are created straight away.",
    on: "border-ok bg-ok-soft text-ok",
  },
  {
    id: "down",
    label: "Down",
    icon: ServerCrash,
    text: "Refuses every request, like an outage. Signups wait safely and retry.",
    on: "border-critical bg-critical-soft text-critical",
  },
  {
    id: "flaky",
    label: "Flaky",
    icon: WifiOff,
    text: "Creates the member, then the reply is lost (a timeout). A naive retry would create a duplicate.",
    on: "border-warning bg-warning-soft text-warning",
  },
];

const STATUS: Record<string, { label: string; icon: LucideIcon; style: string }> = {
  complete: { label: "Complete", icon: CheckCircle2, style: "bg-ok-soft text-ok" },
  pending: { label: "Pending", icon: Clock, style: "bg-pending-soft text-pending" },
  needs_attention: { label: "Needs attention", icon: OctagonAlert, style: "bg-critical-soft text-critical" },
};

const ALERT_LOOK: Record<string, { label: string; icon: LucideIcon; style: string }> = {
  info: { label: "Info", icon: Info, style: "border-info/40 bg-info-soft text-info" },
  warning: { label: "Warning", icon: AlertTriangle, style: "border-warning/40 bg-warning-soft text-warning" },
  critical: { label: "Critical", icon: Siren, style: "border-critical/40 bg-critical-soft text-critical" },
};

export default async function DemoPage() {
  const demo = demoArea(await createVisitorClient());
  const session = await demo.current();
  if (!session) redirect("/join");
  const { signups, events, alerts, members, readAt: now } = await demo.snapshot();
  const mode = MODES.find((m) => m.id === session.membershipMode) ?? MODES[0];

  const refCounts = new Map<string, number>();
  for (const member of members) refCounts.set(member.external_ref, (refCounts.get(member.external_ref) ?? 0) + 1);
  const duplicates = [...refCounts.values()].filter((count) => count > 1).length;
  const pendingCount = signups.filter((s) => s.status === "pending").length;

  return (
    <div className="min-h-screen">
      <AutoRefresh />
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <Brand subtitle="Behind the scenes of the online signup" />
          <p className="text-[14px] text-muted-foreground">
            Private session · resets in{" "}
            {Math.max(1, Math.ceil((session.expiresAt.getTime() - now) / 3_600_000))} h · updates live
          </p>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-5 px-4 py-6 lg:grid-cols-12">
        <section className="border-l-4 border-primary bg-card px-5 py-4 text-[15px] lg:col-span-12">
          <strong className="font-heading text-[18px]">Try it:</strong> take the membership system{" "}
          <strong>Down</strong>, then{" "}
          <Link href="/join" className="font-medium underline underline-offset-4">
            join as a new member
          </Link>
          . The member still gets in with a temporary pass, and the signup waits safely here. Switch it back{" "}
          <strong>Up</strong> and it recovers on its own at its next try (waits grow 1, 2, 4, then 8 minutes). Then try{" "}
          <strong>Flaky</strong>, and <strong>Replay webhook</strong> on any signup to send the same payment twice.
        </section>

        <div className="grid min-w-0 content-start gap-5 lg:col-span-5">
          <Card step="1" title="Membership system" subtitle="The gym's membership software. Switch it to see what happens.">
            <form action={setMembershipMode} className="grid grid-cols-3 gap-2" aria-label="Membership system mode">
              {MODES.map((m) => {
                const active = session.membershipMode === m.id;
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    name="mode"
                    value={m.id}
                    aria-pressed={active}
                    className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-sm border font-heading text-[18px] transition-colors duration-200 ${
                      active ? m.on : "border-border bg-background text-muted-foreground hover:border-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Icon className="size-5" aria-hidden />
                    {m.label}
                  </button>
                );
              })}
            </form>
            <p className="mt-3 text-[15px] text-muted-foreground" role="status">
              <span className="font-semibold text-foreground">{mode.label}:</span> {mode.text}
            </p>
          </Card>

          <Card step="2" title="Join as a new member" subtitle="The real join page, with the demo controls floating over it.">
            <Link
              href="/join"
              className="inline-flex min-h-12 items-center gap-2 bg-primary px-5 text-[16px] font-medium text-primary-foreground transition-[background-color,transform] duration-100 ease-out hover:bg-primary-hover active:scale-[0.98]"
            >
              Open the join page <ArrowRight className="size-4" aria-hidden />
            </Link>
          </Card>
        </div>

        <div className="grid min-w-0 content-start gap-5 lg:col-span-7">
          <Card title="Alerts" subtitle="Warnings and critical alerts also go to the team's Slack through n8n.">
            {alerts.length === 0 ? (
              <Empty>No alerts yet. Take the membership system down and join to trigger one.</Empty>
            ) : (
              <ul className="grid gap-2">
                {alerts.map((alert) => (
                  <AlertRow key={alert.id} alert={alert} now={now} />
                ))}
              </ul>
            )}
          </Card>

          <Card
            title="Our signup records"
            subtitle="Saved before the membership system is called. One per payment."
            aside={pendingCount > 0 ? `${pendingCount} pending` : undefined}
          >
            {signups.length === 0 ? (
              <Empty>No signups yet.</Empty>
            ) : (
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[480px] text-left text-[15px]">
                  <thead className="font-heading text-[14px] tracking-wide text-muted-foreground uppercase">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">Member</th>
                      <th className="py-2 pr-3 font-semibold">Status</th>
                      <th className="py-2 pr-3 font-semibold whitespace-nowrap">Tries · next</th>
                      <th className="py-2 font-semibold">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {signups.map((signup) => (
                      <tr key={signup.id} className="animate-in border-t border-border duration-300 fade-in">
                        <td className="py-2.5 pr-3">
                          <span className="font-semibold">{signup.name}</span>
                          <span className="block text-[13px] text-muted-foreground">
                            {planLabel(signup.plan)} · {formatAud(signup.amount_cents)}
                          </span>
                          <span className="block font-mono text-[12px] text-muted-foreground">{signup.payment_id}</span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusBadge status={signup.status} />
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums">
                          {signup.attempts}
                          <span className="block text-[13px] whitespace-nowrap text-muted-foreground">
                            {signup.status === "pending" ? `next ${timeUntil(signup.next_attempt_at, now)}` : "done"}
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          <form action={replayWebhook}>
                            <input type="hidden" name="signupId" value={signup.id} />
                            <button
                              aria-label={`Replay payment webhook for ${signup.name}`}
                              className="min-h-11 rounded-sm border border-border px-3 text-[14px] font-semibold whitespace-nowrap transition-colors duration-200 hover:border-primary hover:text-primary"
                            >
                              Replay webhook
                            </button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card
            title="Membership system records"
            subtitle="What the membership software holds. It doesn't block duplicates itself; we prevent them."
          >
            <p
              role="status"
              aria-atomic="true"
              className={`mb-3 inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-[15px] font-semibold ${
                duplicates === 0 ? "bg-ok-soft text-ok" : "bg-critical-soft text-critical"
              }`}
            >
              {duplicates === 0 ? <CheckCircle2 className="size-4" aria-hidden /> : <OctagonAlert className="size-4" aria-hidden />}
              {members.length} member{members.length === 1 ? "" : "s"} · {duplicates} duplicate
              {duplicates === 1 ? "" : "s"}
            </p>
            {members.length === 0 ? (
              <Empty>No members created yet.</Empty>
            ) : (
              <ul className="grid gap-1.5 text-[15px]">
                {members.map((member) => (
                  <li key={member.id} className="flex flex-wrap justify-between gap-2 border-t border-border pt-1.5">
                    <span>
                      <span className="font-heading text-[17px] tracking-wide">{member.member_number}</span> ·{" "}
                      {member.name}
                    </span>
                    <span className="text-[14px] text-muted-foreground">{timeAgo(member.created_at, now)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Activity log" subtitle="Every step, newest first.">
            {events.length === 0 ? (
              <Empty>Nothing yet.</Empty>
            ) : (
              <ol className="grid gap-2 text-[15px]">
                {events.map((event) => (
                  <li key={event.id} className="grid animate-in grid-cols-[80px_1fr] gap-2 border-t border-border pt-2 duration-300 fade-in">
                    <span className="text-[13px] text-muted-foreground tabular-nums">{timeAgo(event.created_at, now)}</span>
                    <span>{event.detail}</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </main>

      <footer className="mx-auto max-w-6xl px-4 pb-10 text-[14px] text-muted-foreground">
        Built by{" "}
        <a
          href="https://workwithzeki.vercel.app"
          className="cursor-pointer font-semibold text-primary transition-colors duration-200 hover:text-primary-hover hover:underline"
        >
          Zeki
        </a>{" "}
        as a working demo. Wattlebrook Fitness is fictional and payments are simulated.
      </footer>
    </div>
  );
}

function Card({
  step,
  title,
  subtitle,
  aside,
  children,
}: {
  step?: string;
  title: string;
  subtitle?: string;
  aside?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0 border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="flex items-center gap-2.5 font-heading text-[24px] leading-tight">
          {step && (
            <span className="grid size-8 shrink-0 place-items-center rounded-sm bg-primary text-[18px] text-primary-foreground">
              {step}
            </span>
          )}
          {title}
        </h2>
        {aside && (
          <span className="shrink-0 rounded-sm bg-pending-soft px-2.5 py-1 text-[13px] font-semibold text-pending">{aside}</span>
        )}
      </div>
      {subtitle && <p className="mt-1 mb-4 text-[14px] text-muted-foreground">{subtitle}</p>}
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-[15px] text-muted-foreground">{children}</p>;
}

function planLabel(plan: string) {
  return isPlanId(plan) ? PLANS[plan].label : plan;
}

function StatusBadge({ status }: { status: string }) {
  const look = STATUS[status] ?? { label: status, icon: Info, style: "bg-raised" };
  const Icon = look.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-sm px-2 py-1 text-[13px] font-semibold whitespace-nowrap ${look.style}`}>
      <Icon className="size-3.5" aria-hidden />
      {look.label}
    </span>
  );
}

function AlertRow({ alert, now }: { alert: Alert; now: number }) {
  const look = ALERT_LOOK[alert.level] ?? ALERT_LOOK.info;
  const Icon = look.icon;
  return (
    <li className={`flex animate-in gap-2.5 rounded-sm border px-3 py-2.5 text-[15px] duration-300 fade-in slide-in-from-top-1 ${look.style}`}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="grow">
        <span className="font-semibold">{look.label}:</span> <span className="text-foreground">{alert.message}</span>
      </span>
      <span className="shrink-0 text-[13px] tabular-nums opacity-90">{timeAgo(alert.created_at, now)}</span>
    </li>
  );
}
