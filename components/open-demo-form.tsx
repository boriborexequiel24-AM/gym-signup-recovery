"use client";

import { useActionState } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { openDemo, type OpenDemoState } from "@/app/actions";
import { Button } from "@/components/ui/button";

export function OpenDemoForm() {
  const [state, formAction, pending] = useActionState<OpenDemoState, FormData>(openDemo, { limitReached: false });
  return (
    <form action={formAction} className="grid justify-items-start gap-3">
      <Button
        type="submit"
        disabled={pending}
        className="h-14 cursor-pointer rounded-md px-7 font-heading text-[20px] font-bold tracking-wide uppercase transition-colors duration-200 hover:bg-primary-hover"
      >
        {pending ? (
          <>
            <LoaderCircle className="size-5 animate-spin" aria-hidden /> Opening your demo
          </>
        ) : (
          <>
            Open the demo <ArrowRight className="size-5" aria-hidden />
          </>
        )}
      </Button>
      {state.limitReached && (
        <p role="alert" className="rounded-md bg-critical-soft px-3 py-2 text-[15px] font-semibold text-critical">
          This network has opened the most demo sessions allowed today. Please come back tomorrow.
        </p>
      )}
    </form>
  );
}
