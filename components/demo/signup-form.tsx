"use client";

import { useActionState, useState } from "react";
import { CheckCircle2, LoaderCircle } from "lucide-react";
import { signUp, type SignUpState } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { formatAud, PLANS, type PlanId } from "@/lib/signup/types";

const PLAN_IDS = Object.keys(PLANS) as PlanId[];

const INPUT =
  "h-12 rounded-md border border-border bg-background px-3 text-[16px] text-foreground transition-colors duration-200 placeholder:text-muted-foreground hover:border-muted-foreground";

export function SignupForm({ paymentMode }: { paymentMode: "stripe" | "simulated" }) {
  const stripe = paymentMode === "stripe";
  const [state, formAction, pending] = useActionState<SignUpState, FormData>(signUp, {});
  const [plan, setPlan] = useState<PlanId>("standard");

  return (
    <form action={formAction} className="grid gap-4">
      <div className="grid gap-1.5">
        <label htmlFor="name" className="text-[15px] font-semibold">
          Name
        </label>
        <input id="name" name="name" required maxLength={80} autoComplete="off" defaultValue="Sam Taylor" className={INPUT} />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="email" className="text-[15px] font-semibold">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          maxLength={120}
          autoComplete="off"
          defaultValue="sam@example.com"
          aria-describedby="email-help"
          className={INPUT}
        />
        <p id="email-help" className="text-[13px] text-muted-foreground">
          Use a made-up address. Nothing is sent.
        </p>
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-1.5 text-[15px] font-semibold">Plan</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {PLAN_IDS.map((id) => {
            const selected = plan === id;
            return (
              <label
                key={id}
                className={`relative flex min-h-16 cursor-pointer flex-col justify-center rounded-md border-2 px-3 py-2 transition-colors duration-200 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary ${
                  selected ? "border-primary bg-raised" : "border-border bg-background hover:border-muted-foreground"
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
                <span className="flex items-center justify-between font-heading text-[18px] font-bold tracking-wide uppercase">
                  {PLANS[id].label}
                  {selected && <CheckCircle2 className="size-4 text-primary" aria-hidden />}
                </span>
                <span className="text-[14px] text-muted-foreground">{formatAud(PLANS[id].weeklyCents)}/week</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <Button
        type="submit"
        disabled={pending}
        className="h-14 cursor-pointer rounded-md font-heading text-[19px] font-bold tracking-wide uppercase transition-colors duration-200 hover:bg-primary-hover"
      >
        {pending ? (
          <>
            <LoaderCircle className="size-5 animate-spin" aria-hidden /> {stripe ? "Opening payment" : "Processing payment"}
          </>
        ) : stripe ? (
          `Continue to payment: ${formatAud(PLANS[plan].weeklyCents)}`
        ) : (
          `Join and pay ${formatAud(PLANS[plan].weeklyCents)} (test)`
        )}
      </Button>
      {stripe && (
        <p className="text-[13px] text-muted-foreground">
          Stripe test mode, so no real money moves. Pay with card 4242 4242 4242 4242, any future expiry date and any
          CVC.
        </p>
      )}
      {state.error && (
        <p role="alert" className="rounded-md bg-critical-soft px-3 py-2 text-[15px] font-semibold text-critical">
          {state.error}
        </p>
      )}
    </form>
  );
}
