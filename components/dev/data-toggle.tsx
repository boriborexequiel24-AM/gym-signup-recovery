"use client";

import { useRouter } from "next/navigation";
import { DEV_DATASETS, type DevDataset } from "@/lib/dev/datasets";

/**
 * Development only (never rendered in production): swaps the staff dashboard
 * and the demo controls between the real data and worst-case fixtures. Kept in
 * a cookie, so a reload keeps the choice.
 */
export function DevDataToggle({ current }: { current: DevDataset }) {
  const router = useRouter();
  function choose(id: DevDataset) {
    rememberChoice(id);
    router.refresh();
  }
  return (
    <div
      role="group"
      aria-label="Development data"
      className="fixed bottom-[5.5rem] left-1/2 z-[60] flex max-w-[calc(100vw-1rem)] -translate-x-1/2 gap-0.5 overflow-x-auto rounded-full bg-neutral-200 p-0.5 font-[system-ui] text-[12px] text-neutral-700 shadow lg:bottom-4"
    >
      {DEV_DATASETS.map((d) => (
        <button
          key={d.id}
          type="button"
          aria-pressed={current === d.id}
          onClick={() => choose(d.id)}
          className={`rounded-full px-2.5 py-1 whitespace-nowrap ${current === d.id ? "bg-white text-neutral-900 shadow-sm" : ""}`}
        >
          {d.label}
        </button>
      ))}
    </div>
  );
}

function rememberChoice(id: DevDataset) {
  document.cookie = `wb-dev-data=${id}; path=/; max-age=86400; samesite=lax`;
}
