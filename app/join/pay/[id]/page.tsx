import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { payCheckout } from "@/app/actions";
import { PayButton } from "@/components/join/pay-button";
import { demoArea } from "@/lib/demo";
import { formatAud, isPlanId, PLANS } from "@/lib/signup/types";
import { createVisitorClient } from "@/lib/supabase";

export const metadata = { title: "Payment | Wattlebrook Fitness" };

const ERRORS: Record<string, string> = {
  limit: "This demo session has reached its signup limit. Open a new one tomorrow.",
  failed: "Something went wrong recording the payment. Nothing was charged. Please try again.",
};

/**
 * The simulated payment page, standing in for Stripe's hosted Checkout when
 * no Stripe test keys are set. Leaving it without paying is what starts the
 * "finish joining" reminder.
 */
export default async function PayPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const demo = demoArea(await createVisitorClient());
  if (!(await demo.current())) redirect("/join");
  const checkout = await demo.checkout(id);
  if (!checkout || !isPlanId(checkout.plan)) notFound();
  if (checkout.status === "paid") redirect(`/join/welcome?payment=${encodeURIComponent(checkout.payment_ref)}`);
  const plan = PLANS[checkout.plan];

  return (
    <div className="mx-auto grid max-w-md gap-6">
      <div>
        <p className="flex items-center gap-1.5 text-[14px] text-muted-foreground">
          <Lock className="size-3.5" aria-hidden /> Demo payment page
        </p>
        <h1 className="mt-2 font-heading text-[36px] leading-tight tracking-tight">Pay your first week</h1>
      </div>

      <dl className="grid gap-3 border border-border bg-card p-5 text-[15px]">
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Membership</dt>
          <dd className="font-medium">{plan.label}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="shrink-0 text-muted-foreground">Name</dt>
          <dd className="min-w-0 text-right font-medium wrap-anywhere">{checkout.name}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="shrink-0 text-muted-foreground">Email</dt>
          <dd className="min-w-0 text-right font-medium wrap-anywhere">{checkout.email}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-border pt-3">
          <dt className="font-medium">Due today</dt>
          <dd className="font-heading text-[28px] tabular-nums">{formatAud(checkout.amount_cents)}</dd>
        </div>
        <p className="text-[14px] text-muted-foreground">{plan.term} Then {formatAud(checkout.amount_cents)} a week.</p>
      </dl>

      {error && ERRORS[error] && (
        <p role="alert" className="border-l-2 border-critical bg-critical-soft px-4 py-3 text-[15px] text-critical">
          {ERRORS[error]}
        </p>
      )}

      <form action={payCheckout} className="grid gap-3">
        <input type="hidden" name="checkoutId" value={checkout.id} />
        <PayButton label={`Pay ${formatAud(checkout.amount_cents)}`} />
        <p className="text-[14px] text-muted-foreground">
          No card is asked for. Pressing Pay sends the app the same signed &ldquo;payment succeeded&rdquo; message a
          payment provider would.
        </p>
      </form>

      <div className="border-t border-border pt-5 text-[15px]">
        <Link
          href={`/join?checkout=cancelled&resume=${checkout.id}`}
          className="inline-flex min-h-11 items-center font-medium underline decoration-border underline-offset-4 hover:decoration-foreground"
        >
          Leave without paying
        </Link>
        <p className="mt-1 text-[14px] text-muted-foreground">
          Try it: about 2 minutes later a &ldquo;finish joining&rdquo; email lands in the demo controls&apos; outbox.
          Paying after that still works, and no second reminder is sent.
        </p>
      </div>
    </div>
  );
}
