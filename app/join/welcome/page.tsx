import Link from "next/link";
import { redirect } from "next/navigation";
import { Check, Clock, LoaderCircle } from "lucide-react";
import { AutoRefresh } from "@/components/demo/auto-refresh";
import { demoArea } from "@/lib/demo";
import { isPlanId, PLANS } from "@/lib/signup/types";
import { createVisitorClient } from "@/lib/supabase";

export const metadata = { title: "Welcome | Wattlebrook Fitness" };

const PAYMENT_REF = /^(pay|cs)_[A-Za-z0-9_]{6,200}$/;

/**
 * Where the member lands after paying. What they see never depends on the
 * membership system being up: a door code when it is, a temporary pass when
 * it isn't, and the page updates itself when the record is finished.
 */
export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ payment?: string }> }) {
  const { payment } = await searchParams;
  if (!payment || !PAYMENT_REF.test(payment)) redirect("/join");
  const demo = demoArea(await createVisitorClient());
  if (!(await demo.current())) redirect("/join");
  const signup = await demo.signupByPayment(payment);

  // Stripe sends its webhook a moment after the redirect, so the record may not exist yet.
  if (!signup) {
    return (
      <Shell key="confirming">
        <AutoRefresh everyMs={2000} />
        <p className="flex items-center gap-2 text-[15px] text-muted-foreground" role="status">
          <LoaderCircle className="size-4 animate-spin" aria-hidden /> Confirming your payment
        </p>
        <h1 className="font-heading text-[40px] leading-tight tracking-tight">Nearly there</h1>
        <p className="text-[17px] text-muted-foreground">
          Your payment went through. We&apos;re setting up your membership, which takes a few seconds.
        </p>
      </Shell>
    );
  }

  const firstName = signup.name.split(/\s+/)[0];
  // "Your 6-month membership", not "Your 6 months membership".
  const plan = isPlanId(signup.plan) ? PLANS[signup.plan].inSentence : "new";

  if (signup.status === "complete") {
    return (
      <Shell key="complete">
        <p className="flex items-center gap-2 text-[15px] font-medium text-ok" role="status">
          <Check className="m-draw size-4" strokeWidth={3} aria-hidden /> Payment received
        </p>
        <h1 className="font-heading text-[40px] leading-tight tracking-tight wrap-anywhere md:text-[52px]">
          Welcome to Wattlebrook, {firstName}
        </h1>
        <p className="text-[17px] text-muted-foreground">
          Your {plan} membership is ready. Your door code opens all eight clubs, any hour.
        </p>
        <dl className="grid grid-cols-1 border border-border bg-card min-[400px]:grid-cols-2">
          <div className="border-b border-border p-5 min-[400px]:border-r min-[400px]:border-b-0">
            <dt className="text-[14px] text-muted-foreground">Member number</dt>
            <dd className="mt-1 font-heading text-[30px] tabular-nums">
              <Reel value={signup.member_number} />
            </dd>
          </div>
          <div className="p-5">
            <dt className="text-[14px] text-muted-foreground">Door code</dt>
            <dd className="mt-1 font-heading text-[30px] tracking-[0.08em] tabular-nums">
              <Reel value={signup.door_code} start={4} />
            </dd>
          </div>
        </dl>
        <p className="text-[15px] text-muted-foreground wrap-anywhere">We&apos;ve also emailed these to {signup.email}.</p>
        <Next />
      </Shell>
    );
  }

  // Pending (the membership system is down or slow) or handed to the team: the
  // member never sees an error. They are in today with a temporary pass.
  return (
    <Shell key={signup.status}>
      <AutoRefresh everyMs={4000} />
      <p className="flex items-center gap-2 text-[15px] font-medium text-ok" role="status">
        <Check className="m-draw size-4" strokeWidth={3} aria-hidden /> Payment received
      </p>
      <h1 className="font-heading text-[40px] leading-tight tracking-tight wrap-anywhere md:text-[52px]">You&apos;re in, {firstName}</h1>
      <p className="text-[17px] text-muted-foreground">
        Start training today with your temporary pass. Show it at the front desk of any club.
      </p>
      <div className="border border-border bg-card">
        <div className="m-settle p-5">
          <p className="text-[14px] text-muted-foreground">Temporary pass</p>
          <p className="mt-1 font-heading text-[36px] tracking-[0.12em] select-all">{signup.temp_pass}</p>
        </div>
        {/* Still being finished: a thin bar keeps moving until the door code arrives. */}
        {signup.status === "pending" && <div className="m-sweep" aria-hidden />}
      </div>
      <p className="flex items-start gap-2 text-[15px] text-muted-foreground wrap-anywhere">
        <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
        {signup.status === "needs_attention"
          ? "Our team is finishing your membership card and will be in touch today."
          : `Your member number and door code follow shortly, by email to ${signup.email}. This page updates by itself.`}
      </p>
      <Next />
    </Shell>
  );
}

/** Each state's blocks rise in one after another (globals.css, .m-stagger). */
function Shell({ children }: { children: React.ReactNode }) {
  return <div className="m-stagger mx-auto grid max-w-xl gap-5">{children}</div>;
}

/**
 * A number whose digits roll up into place one by one. The plain number sits
 * underneath (invisible, but what screen readers read and what gets copied);
 * the rolling digits are laid over it, only for the eye.
 */
function Reel({ value, start = 0 }: { value: string | null; start?: number }) {
  if (!value) return null;
  return (
    <span className="m-reel-wrap">
      <span className="m-reel-text select-all">{value}</span>
      <span className="m-reel" aria-hidden>
        {[...value].map((char, index) => (
          <span key={index} style={{ "--d": start + index } as React.CSSProperties}>
            {char}
          </span>
        ))}
      </span>
    </span>
  );
}

function Next() {
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-border pt-5 text-[15px]">
      <a href="/#visit" className="inline-flex min-h-11 items-center font-medium underline decoration-border underline-offset-4 hover:decoration-foreground">
        Find your nearest club
      </a>
      <Link href="/staff" className="inline-flex min-h-11 items-center font-medium underline decoration-border underline-offset-4 hover:decoration-foreground">
        See it on the staff dashboard
      </Link>
    </div>
  );
}
