import { BellRing, CopyCheck, CreditCard, RefreshCw, ServerCrash, ShieldCheck } from "lucide-react";
import { Brand } from "@/components/brand";
import { OpenDemoForm } from "@/components/open-demo-form";

const PROMISES = [
  {
    icon: ShieldCheck,
    title: "No signup is lost",
    text: "The payment is saved in our own database before the membership system is even called.",
  },
  {
    icon: CopyCheck,
    title: "No duplicates",
    text: "A repeated webhook is recorded once, and every retry checks for an existing member first.",
  },
  {
    icon: RefreshCw,
    title: "Recovers on its own",
    text: "A database job retries pending signups until the membership system is back. Nobody has to step in.",
  },
  {
    icon: BellRing,
    title: "You know straight away",
    text: "The first failure raises an alert, and anything still pending after 3 minutes raises a critical one.",
  },
];

const STEPS = [
  { icon: ServerCrash, title: "Take it down", text: "Switch the gym's membership system to Down, or to Flaky." },
  { icon: CreditCard, title: "Join and pay", text: "Sign up as a new member. The payment is simulated." },
  { icon: RefreshCw, title: "Watch it recover", text: "Switch it back Up and watch the signup finish on its own." },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto max-w-6xl px-4 pt-6">
        <Brand subtitle="Fictional gym · working demo" />
      </header>

      <main className="mx-auto max-w-6xl px-4">
        <section className="grid items-center gap-10 py-14 md:py-20 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <p className="font-heading text-[18px] font-semibold tracking-[0.12em] text-primary uppercase">
              Online signup that never drops a member
            </p>
            <h1 className="mt-3 font-heading text-[44px] leading-[0.95] font-bold tracking-tight uppercase md:text-[68px]">
              A gym signup that survives a system outage
            </h1>
            <p className="mt-5 max-w-xl text-[18px] text-muted-foreground">
              A new member pays, but the membership system is down. Take it down yourself, sign up, and watch the
              signup wait safely, recover on its own and raise alerts.
            </p>
            <div className="mt-8">
              <OpenDemoForm />
              <p className="mt-3 max-w-xl text-[14px] text-muted-foreground">
                No sign-up needed: your own private session for 24 hours. No card is ever asked for. Please use made-up
                names and emails.
              </p>
            </div>
          </div>

          <ol className="grid gap-3" aria-label="How to try it">
            {STEPS.map(({ icon: Icon, title, text }, index) => (
              <li
                key={title}
                className="flex animate-in items-start gap-4 rounded-xl border border-border bg-card p-5 duration-300 fade-in slide-in-from-bottom-2"
                style={{ animationDelay: `${index * 80}ms`, animationFillMode: "both" }}
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-md bg-raised font-heading text-[22px] font-bold text-primary">
                  {index + 1}
                </span>
                <span>
                  <span className="flex items-center gap-2 font-heading text-[22px] font-bold tracking-wide uppercase">
                    <Icon className="size-5 text-primary" aria-hidden /> {title}
                  </span>
                  <span className="mt-1 block text-[15px] text-muted-foreground">{text}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="promises" className="border-t border-border py-14">
          <h2 id="promises" className="font-heading text-[32px] font-bold tracking-wide uppercase md:text-[40px]">
            Four promises, all tested
          </h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PROMISES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="rounded-xl border border-border bg-card p-6">
                <span className="grid size-11 place-items-center rounded-md bg-primary text-primary-foreground" aria-hidden>
                  <Icon className="size-5" />
                </span>
                <h3 className="mt-4 font-heading text-[22px] font-bold tracking-wide uppercase">{title}</h3>
                <p className="mt-1 text-[15px] text-muted-foreground">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mb-14 grid gap-6 rounded-xl bg-primary p-8 text-primary-foreground md:grid-cols-[1fr_auto] md:items-center md:p-10">
          <div>
            <h2 className="font-heading text-[32px] leading-none font-bold tracking-wide uppercase md:text-[40px]">
              Break it yourself
            </h2>
            <p className="mt-2 max-w-xl text-[16px] font-medium">
              Every visitor gets their own private membership system to take down. Nothing you do affects anyone else.
            </p>
          </div>
          <div className="[&_button]:bg-background [&_button]:text-foreground [&_button:hover]:bg-raised">
            <OpenDemoForm />
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap gap-x-6 gap-y-2 border-t border-border px-4 py-8 text-[14px] text-muted-foreground">
        <span>Wattlebrook Fitness is fictional. Payments are simulated.</span>
        <a
          href="https://workwithzeki.vercel.app"
          className="cursor-pointer font-semibold text-primary underline-offset-4 transition-colors duration-200 hover:text-primary-hover hover:underline"
        >
          Built by Zeki
        </a>
      </footer>
    </div>
  );
}
