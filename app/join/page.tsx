import { JoinForm } from "@/components/join/join-form";
import { stripeSettings } from "@/lib/config";
import { demoArea } from "@/lib/demo";
import { devDataset } from "@/lib/dev/dataset";
import { WORST_MEMBER } from "@/lib/dev/worst-case";
import { isPlanId, type PlanId } from "@/lib/signup/types";
import { createVisitorClient } from "@/lib/supabase";

export const metadata = { title: "Join Wattlebrook Fitness" };

const NEXT_STEPS = [
  { title: "Pay the first week", text: "Weekly by direct debit after that. No joining fee." },
  { title: "Get your door code", text: "On screen and by email the moment you've paid. Train today." },
  { title: "Use any of the eight clubs", text: "Your code opens every Wattlebrook door, 24/7." },
];

export default async function JoinPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string; limit?: string; resume?: string }>;
}) {
  const { checkout, limit, resume } = await searchParams;
  const paymentMode = stripeSettings() ? "stripe" : "simulated";

  // "Finish joining" from the reminder email: the form comes back filled in.
  let initial: { name: string; email: string; plan: PlanId } = { name: "Sam Taylor", email: "sam@example.com", plan: "standard" };
  // Development only: the worst-case member, entered through the real form.
  if ((await devDataset()) === "worst") initial = { ...WORST_MEMBER, plan: "standard" };
  let resumed = false;
  if (resume) {
    const demo = demoArea(await createVisitorClient());
    const previous = (await demo.current()) ? await demo.checkout(resume) : null;
    if (previous && isPlanId(previous.plan)) {
      initial = { name: previous.name, email: previous.email, plan: previous.plan };
      resumed = true;
    }
  }

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-16">
      <div className="min-w-0">
        <h1 className="font-heading text-[40px] leading-[1.02] tracking-tight md:text-[56px]">
          {resumed ? "Pick up where you left off" : "Join Wattlebrook Fitness"}
        </h1>
        <p className="mt-3 max-w-xl text-[17px] text-muted-foreground">
          {resumed
            ? "Your details are filled in. Check your membership and carry on to payment."
            : "Eight clubs across NSW, open 24/7. Choose a membership and you can train today."}
        </p>

        {checkout === "cancelled" && (
          <p role="status" className="mt-6 border-l-2 border-warning bg-warning-soft px-4 py-3 text-[15px] text-warning">
            You left the payment page. Nothing was charged. Your details are kept below whenever you&apos;re ready.
          </p>
        )}
        {limit && (
          <p role="alert" className="mt-6 border-l-2 border-critical bg-critical-soft px-4 py-3 text-[15px] text-critical">
            This network has opened the most demo sessions allowed today. Please come back tomorrow.
          </p>
        )}

        <div className="mt-8">
          <JoinForm initial={initial} paymentMode={paymentMode} />
        </div>
      </div>

      <aside className="grid content-start gap-6 lg:pt-3" aria-labelledby="next-h">
        {/* eslint-disable-next-line @next/next/no-img-element -- a static file with its own sizes, like the site */}
        <img
          src="/assets/img/photo-f174898454-960.webp"
          srcSet="/assets/img/photo-f174898454-500.webp 500w, /assets/img/photo-f174898454-960.webp 960w"
          sizes="(max-width: 1023px) 100vw, 380px"
          width={960}
          height={636}
          alt="A bright room of weight machines on a pale wooden floor"
          className="aspect-[3/2] w-full object-cover max-lg:hidden"
        />
        <div>
          <h2 id="next-h" className="font-heading text-[22px]">
            What happens next
          </h2>
          <ol className="mt-3 grid gap-3">
            {NEXT_STEPS.map((step, index) => (
              <li key={step.title} className="grid grid-cols-[2rem_1fr] gap-x-2 border-t border-border pt-3">
                <span className="font-heading text-[18px] text-muted-foreground tabular-nums">{index + 1}</span>
                <span>
                  <span className="block text-[15px] font-medium">{step.title}</span>
                  <span className="block text-[14px] text-muted-foreground">{step.text}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </aside>
    </div>
  );
}
