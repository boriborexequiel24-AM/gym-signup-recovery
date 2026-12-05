# Wattlebrook Fitness: signup recovery demo

A working demo of an online gym signup that survives a membership system outage. A new member pays, but the membership system is down, so their member record can't be created. This system makes sure that:

- **No signup or payment is lost or duplicated.**
- **The member gets in straight away** with a temporary pass, as if nothing went wrong.
- **It recovers on its own** once the membership system is back.
- **The team knows straight away** that it happened, while the member never sees an error.

**[Try the live demo](https://gym-signup-recovery.vercel.app)**. The demo opens on the website of Wattlebrook Fitness, a fictional gym with 8 clubs in NSW. Press "Join now", take the membership system down yourself in the floating demo controls, sign up, and watch it wait, retry and recover on the staff dashboard (`/staff`). Every email the member would get shows in the demo controls' outbox.

> Built by [Zeki](https://workwithzeki.vercel.app) as a working demo for a job application. Wattlebrook Fitness is fictional, payments run in Stripe test mode (no real money moves), and every visitor gets a private session that resets after 24 hours.

## How it works

```mermaid
flowchart LR
    M[Member] -->|joins and pays| P[Stripe Checkout<br/>test mode]
    P -->|signed webhook| W[Webhook endpoint]
    W -->|1. save signup first<br/>unique payment ID| DB[(Supabase<br/>source of truth)]
    W -->|2. check, then create| MS[Membership system<br/>fake: up / down / flaky]
    CRON[Database job<br/>every minute] -->|wakes| R[Retry worker]
    R -->|check, then create| MS
    R -->|update status| DB
    DB -->|new alert| N[n8n] --> S[Slack]
    CRON -->|still pending after 3 min| DB
```

1. **The payment webhook saves the signup before anything else.** The member pays on Stripe's hosted Checkout page, and Stripe calls our webhook, which checks Stripe's signature. Our own database is the source of truth, not the membership system. The Checkout session ID is unique, so a webhook delivered twice, or twice at the same moment, is recorded once.
2. **It tries to create the member straight away.** If the membership system is up, the member gets their member number and door code in a couple of seconds.
3. **If it's down, the member never notices.** They see "You're in!" with a temporary pass they can use at the front desk straight away, and their member number follows once the record is created. The outage only shows up for the team, in alerts.
4. **A database job wakes the retry worker every minute** while anything is due. Waits between tries grow from 1 to 2, 4, then 8 minutes.
5. **Every attempt checks the membership system before creating.** If an earlier attempt created the member but its reply was lost, the retry links that member instead of creating a duplicate.
6. **Alerts:** the first failure raises a warning, and anything still pending after 3 minutes raises a critical alert. Both show on the page and go to Slack through n8n.
7. **Unfinished signups get one reminder per person.** Pressing "Continue to payment" saves the checkout first. If it isn't paid within 2 minutes (a day or so in production), a database job sends one "finish joining" email with a link that brings the form back filled in. Paying cancels it, paying late still works, coming back and starting again moves the timer to the new checkout, and Stripe's own expiry is a backup that never sends a second one.
8. **The member always hears from us once per step:** a welcome with their door code, or a temporary pass during an outage and the door code once it recovers, or a note that the team will be in touch if retries run out.
9. **The staff dashboard** shows every signup and its retries, checkouts that weren't paid, the membership system's health (read from our own calls to it, since it has no health check), alerts, and who needs a person, with what to do.

## What happens when things go wrong

| Situation | What the system does |
|---|---|
| Membership system down when the member pays | Signup saved as pending. The member sees no error: they're welcomed in with a temporary pass. Warning alert for the team. Retries on its own. |
| Still pending after 3 minutes (30 in production) | One critical alert, raised by the database itself, so it fires even if the app is down. |
| Membership system comes back | The next retry creates the member, shows the access details and records a "recovered" alert. |
| Member created, but the reply was lost (timeout) | The retry checks first, finds the member and links it. No duplicate. |
| Payment webhook arrives twice, or at the same moment | Unique payment ID: recorded once, the repeat is logged and ignored. |
| Two workers run at once | Each signup is leased for 60 seconds and locked rows are skipped, so only one works on it. |
| Down for a long time | After 8 attempts the signup is marked "needs attention" with a critical alert. The member keeps their working pass and is told the team will be in touch today. |
| Forged "payment succeeded" call | Rejected: every webhook must carry a valid signature. |
| Database error while saving a Stripe payment | The webhook fails, and Stripe delivers it again (it retries for up to three days). Nothing is lost. |
| Payment for a demo session that has expired | Acknowledged, so Stripe stops retrying something a retry can't fix. |
| A Checkout session that doesn't match a plan (wrong amount or currency) | Refused and never saved. Stripe shows the failed delivery in its dashboard. |
| n8n or Slack unreachable | The alert is still recorded and shown. Forwarding never blocks or fails anything. |
| Member leaves the payment page without paying | One "finish joining" email after the timer, never two, even if Stripe's expiry also fires. |
| Member pays after the reminder | Welcomed as normal, and no more reminders. |
| Member leaves the payment page, comes back and pays | No reminder: the newer checkout carries the timer, and paying cancels it. |

## Design decisions

- **The database is the source of truth, not the membership system.** We never depend on an outside system to remember that someone paid.
- **Fixed rules, not AI, decide what happens.** Retries, duplicate checks and alerts are plain logic you can test and predict.
- **Retries run inside Supabase (pg_cron + pg_net),** so recovery doesn't depend on a laptop or a separate server being on. n8n is used where it fits best: routing alerts to Slack.
- **No admin keys in the app.** Visitors use anonymous Supabase sessions with row-level security. Server code without a visitor (webhook, worker, membership API) uses the public key plus a shared secret that unlocks only the few database functions it needs.
- **The fake membership system doesn't stop duplicates on its own,** like most real membership software. Preventing them is our job.

- **Stripe test mode only.** The app refuses live Stripe keys, so the public demo can never take a real payment. Without Stripe keys it falls back to a simulated payment that goes through the same code.

### What changes in production

- Stripe live keys, and a recurring subscription instead of the demo's one-off first-week payment (one-off payments stop a public demo piling up test subscriptions that renew forever).
- The gym's real membership API, or a browser automation where it has no API, behind the same "check, then create" client.
- Real emails or SMS to the member. The demo shows them in an outbox and only ever forwards copies to the builder's own inbox.
- A 30-minute stale threshold, and alerts routed by severity.

## Security and privacy

- Card details never touch this system. Only the payment provider handles them.
- Secrets live in environment variables and `gym.settings`, never in code.
- Each visitor sees only their own session's data (row-level security, tested).
- Visitors' IP addresses are only stored as salted hashes, for the daily demo limit.
- The database's calls to n8n carry a shared secret, and the email workflow can only send to one fixed inbox.

## Tests

40 tests run against a real local Supabase (Postgres, auth, row-level security) with this repo's migrations. Stripe webhooks are signed offline with Stripe's own SDK, so no Stripe account is needed. They cover: invalid signatures, repeated and simultaneous webhooks (simulated and Stripe), paid and unpaid Checkout sessions, wrong amounts or currencies, live Stripe keys being refused, recovery after an outage, no early retries, the stale alert firing once, giving up after 8 attempts, the flaky case with no duplicate, one worker per signup, wrong secrets, the "finish joining" reminder (once per person, cancelled by payment, Stripe expiry as backup), one email per step, the staff dashboard's health reading, and visitors' data staying private. GitHub Actions runs them on every push, with typecheck, lint and a production build.

```bash
npm run db:start
```
```bash
npm test
```

## Run it locally

You need Node 24 and Docker Desktop.

```bash
npm install
```
```bash
npm run db:start
```

Copy `.env.example` to `.env.local` and fill it in. The local secrets are in `supabase/seed.sql`, and the URL and anon key come from `supabase status`. Then:

```bash
npm run dev
```

Open http://localhost:3000 for the gym site, or http://localhost:3000/join to start the demo. The database job reaches your dev server at `host.docker.internal:3000`.

To pay through Stripe locally (optional), add your Stripe test secret key as `STRIPE_SECRET_KEY`, then forward Stripe's webhooks to your dev server with the [Stripe CLI](https://docs.stripe.com/stripe-cli):

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```

It prints a `whsec_...` signing secret: put it in `STRIPE_WEBHOOK_SECRET` and restart `npm run dev`. Pay with test card `4242 4242 4242 4242`, any future expiry and any CVC.

## Project layout

| Path | What's in it |
|---|---|
| `public/index.html` | The gym website (static, the web developer's side), with `privacy.html`, `terms.html` and `credits.html` |
| `public/assets/` | The design kit the site loads (from the `design-taste-frontend` skill) and the photos |
| `app/join/` | The join flow: form, simulated payment page and welcome page |
| `components/join/` | The join form and the floating demo controls (membership switch and outbox) |
| `supabase/migrations/` | Tables, row-level security, the secret-checked functions, and the background jobs |
| `lib/signup/worker.ts` | Payment webhook handling and the retry worker |
| `lib/signup/stripe.ts` | Stripe Checkout page settings and Stripe's webhook |
| `lib/signup/membership.ts` | The fake membership system and the client that talks to it |
| `app/api/` | Webhook, retry worker and fake membership API endpoints |
| `app/staff/` | The staff dashboard: signups, checkouts, membership system health, alerts and the activity log |
| `lib/staff.ts` | Reads the membership system's health from our own calls to it |
| `lib/dev/` | Development only: worst-case fixtures and the data toggle behind them |
| `n8n/` | The n8n workflows: alerts to Slack, and optional copies of the demo's emails to one inbox |
| `deploy/` | How the live demo is set up: a check of the shared Supabase project and the step-by-step guide |
| `tests/` | The tests |

## Built with

Static HTML and CSS for the gym site (Bricolage Grotesque and Figtree), Next.js 16, React 19, TypeScript, Tailwind CSS 4, shadcn/ui, Supabase (Postgres, Auth, row-level security, pg_cron, pg_net), Stripe (Checkout and webhooks, test mode), n8n, Slack, Vitest, GitHub Actions and Vercel. Built with Claude Code.
