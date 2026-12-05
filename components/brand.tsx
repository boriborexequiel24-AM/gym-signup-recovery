import { Dumbbell } from "lucide-react";

/** The fictional gym's logo: an orange block with a dumbbell, and the name. */
export function Brand({ subtitle }: { subtitle?: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground" aria-hidden>
        <Dumbbell className="size-5" />
      </span>
      <span className="leading-tight">
        <span className="block font-heading text-[22px] font-bold tracking-wide uppercase">Wattlebrook Fitness</span>
        {subtitle && <span className="block text-[13px] text-muted-foreground">{subtitle}</span>}
      </span>
    </div>
  );
}
