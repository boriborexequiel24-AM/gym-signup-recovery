"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";

/**
 * Turns on live-update motion (html[data-live], see globals.css) two frames
 * after each page has painted. Until then nothing animates on arrival, so a
 * page load or a client navigation shows its content at once, and only what
 * changes while someone watches (a new email, a status change) moves.
 */
export function LiveMotion() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    const root = document.documentElement;
    delete root.dataset.live;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        root.dataset.live = "";
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [pathname]);
  return null;
}
