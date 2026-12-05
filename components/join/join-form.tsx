"use client";

import { useActionState, useState } from "react";
import { ArrowRight, Check, LoaderCircle } from "lucide-react";
import { startJoin, type JoinState } from "@/app/actions";
import { formatAud, PLANS, type PlanId } from "@/lib/signup/types";

const PLAN_IDS = Object.keys(PLANS) as PlanId[];

const INPUT =
  "h-12 w-full border border-border bg-card px-3 text-[16px] text-foreground transition-colors placeholder:text-muted-foreground hover:border-muted-foreground focus-visible:border-foreground focus-visible:outline-none";

export function JoinForm({
  initial,
  paymentMode,
}: {
  initial: { name: string; email: string; plan: PlanId };
  paymentMode: "stripe" | "simulated";
}) {
  const [state, formAction, pending] = useActionState<JoinState, FormData>(startJoin, {});
  const values = state.values ?? initial;
  const [plan, setPlan] = useState<PlanId>(PLAN_IDS.includes(values.plan as PlanId) ? (values.plan as PlanId) : "standard");

  return (
    <form action={formAction} className="grid gap-7">
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-[15px] font-medium">Choose your membership</legend>
        {PLAN_IDS.map((id, index) => {
          const selected = plan === id;
          return (
            <label
              key={id}
              style={{ "--i": index } as React.CSSProperties}
              className={`m-plan relative grid cursor-pointer grid-cols-[1fr_auto] items-start gap-x-4 gap-y-0.5 border px-4 py-3.5 transition-[border-color,background-color,scale] duration-100 ease-out select-none active:scale-[0.99] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-foreground ${
                selected ? "border-foreground bg-card" : "border-border hover:border-muted-foreground"
              }`}
            >
              <input
                type="radio"
                name="plan"
                value={id}
                checked={selected}
                onChange={() => setPlan(id)}
                className="sr-only"
              />
              <span className="flex items-center gap-2 font-heading text-[20px] leading-tight">
                <span
                  className={`grid size-5 shrink-0 place-items-center border transition-[background-color,border-color] duration-150 ease-out ${
                    selected ? "border-foreground bg-foreground text-background" : "border-muted-foreground"
                  }`}
                  aria-hidden
                >
                  {selected && <Check className="m-pop size-3.5" strokeWidth={3} />}
                </span>
                {PLANS[id].label}
              </span>
              <span className="text-right font-heading text-[20px] leading-tight tabular-nums">
                {formatAud(PLANS[id].weeklyCents)}
                <span className="font-sans text-[14px] text-muted-foreground"> /week</span>
              </span>
              <span className="col-span-2 pl-7 text-[14px] text-muted-foreground">{PLANS[id].term}</span>
            </label>
          );
        })}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <label htmlFor="name" className="text-[15px] font-medium">
            Your name
          </label>
          <input
            id="name"
            name="name"
            required
            maxLength={80}
            autoComplete="name"
            enterKeyHint="next"
            defaultValue={values.name}
            className={INPUT}
          />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="email" className="text-[15px] font-medium">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            maxLength={120}
            autoComplete="email"
            enterKeyHint="go"
            defaultValue={values.email}
            aria-describedby="email-help"
            className={INPUT}
          />
        </div>
        <p id="email-help" className="text-[14px] text-muted-foreground sm:col-span-2">
          A made-up address is fine. Emails show in the demo&apos;s outbox and are never sent to it.
        </p>
      </div>

      {state.error && (
        <p role="alert" className="border-l-2 border-critical bg-critical-soft px-4 py-3 text-[15px] text-critical">
          {state.error}
        </p>
      )}

      <div className="grid gap-2">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-14 w-full items-center justify-center gap-2 bg-primary px-6 text-[17px] font-medium text-primary-foreground transition-[background-color,scale] duration-100 ease-out hover:bg-primary-hover active:scale-[0.98] disabled:opacity-80 sm:w-auto sm:justify-self-start"
        >
          {pending ? (
            <>
              <LoaderCircle className="size-5 animate-spin" aria-hidden /> Opening the payment page
            </>
          ) : (
            <>
              Continue to payment: {formatAud(PLANS[plan].weeklyCents)}
              <ArrowRight className="size-5" aria-hidden />
            </>
          )}
        </button>
        <p className="text-[14px] text-muted-foreground">
          {paymentMode === "stripe"
            ? "You pay the first week on Stripe's secure page (test mode, no real card)."
            : "You pay the first week on the next page. In this demo the payment is simulated."}
        </p>
      </div>
    </form>
  );
}
