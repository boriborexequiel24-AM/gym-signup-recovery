"use client";

import { useFormStatus } from "react-dom";
import { LoaderCircle } from "lucide-react";

/** The pay button, pressed state included, so a slow webhook never invites a second tap. */
export function PayButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex min-h-14 w-full items-center justify-center gap-2 bg-primary px-6 text-[17px] font-medium text-primary-foreground transition-[background-color,transform] duration-100 ease-out hover:bg-primary-hover active:scale-[0.98] disabled:opacity-80"
    >
      {pending ? (
        <>
          <LoaderCircle className="size-5 animate-spin" aria-hidden /> Paying
        </>
      ) : (
        label
      )}
    </button>
  );
}
