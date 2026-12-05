/** The leaf mark, the same as the gym site's. */
export function LeafMark({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 fill-current ${className}`} aria-hidden>
      <path d="M3 21C3 10 10 3 21 3c0 11-7 18-18 18z" />
    </svg>
  );
}

/**
 * The fictional gym's logo: the leaf and the name, linking back to the site.
 * A plain link: "/" is the static site, not a Next.js route.
 */
export function Brand({ subtitle }: { subtitle?: string }) {
  return (
    <a href="/" className="flex min-h-11 items-center gap-2.5">
      <LeafMark />
      <span className="leading-tight">
        <span className="block font-heading text-[22px] tracking-[-0.02em]">Wattlebrook</span>
        {subtitle && <span className="block text-[13px] text-muted-foreground">{subtitle}</span>}
      </span>
    </a>
  );
}
