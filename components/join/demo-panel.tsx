"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { ArrowRight, Mail, Server, ServerCrash, SlidersHorizontal, WifiOff, X, type LucideIcon } from "lucide-react";
import { setMembershipMode } from "@/app/actions";
import { timeAgo } from "@/lib/format";
import type { MembershipMode } from "@/lib/signup/types";

export type PanelEmail = {
  id: number;
  kind: string;
  to: string;
  subject: string;
  body: string;
  createdAt: string;
  checkoutId: string | null;
};

const MODES: { id: MembershipMode; label: string; icon: LucideIcon; text: string }[] = [
  { id: "up", label: "Up", icon: Server, text: "Working normally. New members get their door code straight away." },
  { id: "down", label: "Down", icon: ServerCrash, text: "An outage. Members still get in with a temporary pass, and the signup retries on its own." },
  { id: "flaky", label: "Flaky", icon: WifiOff, text: "Creates the member, then the reply is lost. The retry checks first, so no duplicate." },
];

const STORAGE_KEY = "wb-demo-panel";

export function DemoPanel({
  hasSession,
  mode,
  emails,
  readAt,
  paymentMode,
  on,
}: {
  hasSession: boolean;
  mode: MembershipMode;
  emails: PanelEmail[];
  readAt: number;
  paymentMode: "stripe" | "simulated";
  /** The staff dashboard refreshes itself, and links back to the join page instead. */
  on: "join" | "staff";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Off until the panel's first state is settled, so a page load shows it
  // already open (or closed) instead of animating it every time.
  const [motion, setMotion] = useState(false);
  const [unseen, setUnseen] = useState(0);
  const lastCount = useRef(emails.length);
  const current = MODES.find((m) => m.id === mode) ?? MODES[0];

  // On the join pages: open by default on a wide screen (reviewers should see
  // it), closed on a phone where it would cover the form. On the staff
  // dashboard it starts closed, since it would cover the health panel. The
  // visitor's own choice is kept, per page.
  const storageKey = `${STORAGE_KEY}-${on}`;
  useEffect(() => {
    const stored = localStorage.getItem(storageKey);
    const wide = window.matchMedia("(min-width: 1024px)").matches;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the browser once, after hydration
    setOpen(stored ? stored === "open" : on === "join" && wide);
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setMotion(true));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [storageKey, on]);

  function toggle(next: boolean) {
    setOpen(next);
    if (next) setUnseen(0);
    localStorage.setItem(storageKey, next ? "open" : "closed");
  }

  // New emails while the panel is closed show as a count on its button.
  useEffect(() => {
    const added = emails.length - lastCount.current;
    lastCount.current = emails.length;
    if (added > 0 && !open) setUnseen((n) => n + added);
  }, [emails.length, open]);

  // Live: the outbox and the switch re-read every few seconds while visible.
  useEffect(() => {
    if (!hasSession || on === "staff") return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [hasSession, on, router]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      localStorage.setItem(storageKey, "closed");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, storageKey]);

  return (
    <>
      <button
        type="button"
        onClick={() => toggle(!open)}
        aria-expanded={open}
        aria-controls="demo-panel"
        className={`fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] z-40 flex min-h-12 items-center gap-2 rounded-sm bg-foreground px-4 text-[15px] font-medium text-background shadow-lg transition-transform duration-100 ease-out active:scale-[0.97] ${
          open ? "max-lg:hidden" : ""
        }`}
      >
        <SlidersHorizontal className="size-4" aria-hidden />
        Demo controls
        {unseen > 0 && (
          <span key={unseen} className="m-pop grid min-w-6 place-items-center rounded-sm bg-background px-1.5 text-[13px] text-foreground tabular-nums">
            {unseen}
            <span className="sr-only"> new email{unseen === 1 ? "" : "s"}</span>
          </span>
        )}
      </button>

      <aside
        id="demo-panel"
        aria-label="Demo controls"
        data-open={open}
        data-motion={motion || undefined}
        inert={!open}
        className="demo-panel fixed inset-x-0 bottom-0 z-50 flex max-h-[82dvh] flex-col border-t border-border bg-card shadow-2xl lg:inset-x-auto lg:right-4 lg:bottom-20 lg:max-h-[calc(100dvh-7rem)] lg:w-[380px] lg:border"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 pt-4 pb-3">
          <div>
            <h2 className="font-heading text-[20px] leading-tight">Demo controls</h2>
            <p className="text-[14px] text-muted-foreground">Behind the scenes. A real member never sees this panel.</p>
          </div>
          <button
            type="button"
            onClick={() => toggle(false)}
            className="-mr-2 grid size-11 shrink-0 place-items-center rounded-sm transition-colors hover:bg-raised active:bg-raised"
            aria-label="Close demo controls"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 overflow-y-auto overscroll-contain px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
          <section aria-labelledby="mode-h">
            <h3 id="mode-h" className="mb-2 text-[13px] font-medium">
              The gym&apos;s membership system
            </h3>
            <form action={setMembershipMode} className="grid grid-cols-3 gap-2">
              {MODES.map((m) => (
                <ModeButton key={m.id} mode={m} active={m.id === mode} />
              ))}
            </form>
            <p className="mt-2 text-[14px] leading-snug" role="status">
              <span key={mode} className="m-fade">
                <span className="font-medium">{current.label}:</span> {current.text}
              </span>
            </p>
          </section>

          <section aria-labelledby="outbox-h">
            <h3 id="outbox-h" className="mb-1 flex items-center gap-2 text-[13px] font-medium">
              <Mail className="size-4" aria-hidden /> Outbox
              <span className="text-muted-foreground tabular-nums">({emails.length})</span>
            </h3>
            <p className="mb-2 text-[14px] leading-snug text-muted-foreground">
              Every email the member would get. Nothing is really sent to the address typed in.
            </p>
            {emails.length === 0 ? (
              <p className="border border-dashed border-border px-3 py-3 text-[14px] text-muted-foreground">
                No emails yet. Join, or open the payment page and leave without paying: a &ldquo;finish
                joining&rdquo; email lands here about 2 minutes later.
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-2">
                {emails.map((email, index) => (
                  <li key={email.id} className="m-arrive">
                    <details className="m-accordion group border border-border bg-background" open={index === 0}>
                      <summary className="flex min-h-12 cursor-pointer list-none items-start justify-between gap-3 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
                        <span className="min-w-0">
                          <span className="block text-[15px] leading-snug font-medium wrap-anywhere">{email.subject}</span>
                          <span className="block truncate text-[13px] text-muted-foreground" title={email.to}>
                            To {email.to}
                          </span>
                        </span>
                        <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">
                          {timeAgo(email.createdAt, readAt)}
                        </span>
                      </summary>
                      <div className="border-t border-border px-3 py-3">
                        <p className="text-[14px] leading-relaxed whitespace-pre-wrap wrap-anywhere select-text">{email.body}</p>
                        {email.kind === "finish_joining" && email.checkoutId && (
                          <Link
                            href={`/join?resume=${email.checkoutId}`}
                            className="mt-3 inline-flex min-h-11 items-center gap-2 bg-primary px-4 text-[15px] font-medium text-primary-foreground transition-transform duration-100 active:scale-[0.97]"
                          >
                            Finish joining <ArrowRight className="size-4" aria-hidden />
                          </Link>
                        )}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="grid gap-1 text-[14px] leading-snug text-muted-foreground">
            <p>
              Payment:{" "}
              {paymentMode === "stripe"
                ? "Stripe test mode. Card 4242 4242 4242 4242, any future date, any CVC."
                : "simulated, the same way a Stripe webhook arrives. No card is asked for."}
            </p>
            <Link
              href={on === "staff" ? "/join" : "/staff"}
              className="mt-2 inline-flex min-h-11 items-center gap-2 font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
            >
              {on === "staff" ? "Join as a new member" : "Open the staff dashboard"} <ArrowRight className="size-4" aria-hidden />
            </Link>
          </section>
        </div>
      </aside>
    </>
  );
}

function ModeButton({ mode, active }: { mode: (typeof MODES)[number]; active: boolean }) {
  const { pending, data } = useFormStatus();
  const choosing = pending && data?.get("mode") === mode.id;
  const Icon = mode.icon;
  return (
    <button
      name="mode"
      value={mode.id}
      aria-pressed={active}
      disabled={pending}
      className={`flex min-h-14 flex-col items-center justify-center gap-0.5 border text-[15px] font-medium transition-[scale,background-color,border-color] duration-100 ease-out active:scale-[0.97] disabled:opacity-70 ${
        active
          ? mode.id === "up"
            ? "border-ok bg-ok-soft text-ok"
            : mode.id === "down"
              ? "border-critical bg-critical-soft text-critical"
              : "border-warning bg-warning-soft text-warning"
          : "border-border bg-background hover:border-foreground"
      }`}
    >
      <Icon className={`size-4 ${choosing ? "animate-pulse" : ""}`} aria-hidden />
      {mode.label}
    </button>
  );
}
