import { ArrowLeft } from "lucide-react";
import { Brand } from "@/components/brand";
import { DevDataSwitch } from "@/components/dev/dev-data-switch";
import { DemoControls } from "@/components/join/demo-controls";

export const dynamic = "force-dynamic";

/** The join pages: the gym's own header, the page, and the floating demo controls. */
export default function JoinLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-border pt-[env(safe-area-inset-top,0px)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <Brand />
          <a
            href="/"
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-[15px] font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden />
            <span className="max-[379px]:hidden">Back to the site</span>
            <span className="min-[380px]:hidden">The site</span>
          </a>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl grow px-5 pt-8 pb-28 md:pt-12">{children}</main>
      <footer className="border-t border-border">
        <p className="mx-auto max-w-6xl px-5 pt-5 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] text-[14px] text-muted-foreground lg:pb-5">
          Wattlebrook Fitness is fictional. This is a working demo built by{" "}
          <a href="https://workwithzeki.vercel.app" className="font-medium text-foreground underline underline-offset-4">
            Zeki
          </a>
          . No real money moves.
        </p>
      </footer>
      <DemoControls />
      <DevDataSwitch />
    </div>
  );
}
