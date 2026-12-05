# Wattlebrook Fitness: signup recovery demo

A working demo of an online gym signup that survives a membership system outage. A new member pays, but the membership system is down, so their member record can't be created. This system makes sure that:

- **No signup or payment is lost or duplicated.**
- **The member gets in straight away** with a temporary pass, as if nothing went wrong.
- **It recovers on its own** once the membership system is back.
- **The team knows straight away** that it happened, while the member never sees an error.

**[Try the live demo]([LIVE_URL])**. Take the membership system down yourself, sign up, and watch it wait, retry and recover.

> Built by [Zeki](https://workwithzeki.vercel.app) as a working demo for a job application. Wattlebrook Fitness is fictional, payments are simulated, and every visitor gets a private session that resets after 24 hours.

## How it works

```mermaid
flowchart LR
    M[Member] -->|joins and pays| P[Payment provider<br/>simulated, Stripe in production]
    P -->|signed webhook| W[Webhook endpoint]
    W -->|1. save signup first<br/>unique payment ID| DB[(Supabase<br/>source of truth)]
    W -->|2. check, then create| MS[Membership system<br/>fake: up / down / flaky]
    CRON[Database job<br/>every minute] -->|wakes| R[Retry worker]
    R -->|check, then create| MS
    R -->|update status| DB
    DB -->|new alert| N[n8n] --> S[Slack]
    CRON -->|still pending after 3 min| DB
```

1. **The payment webhook saves the signup before anything else.** Our own database is the source of truth, not the membership system. The payment ID is unique, so a webhook delivered twice, or twice at the same moment, is recorded once.
2. **It tries to create the member straight away.** If the membership system is up, the member gets their member number and door code in a couple of seconds.
3. **If it's down, the member never notices.** They see "You're in!" with a temporary pass they can use at the front desk straight away, and their member number follows once the record is created. The outage only shows up for the team, in alerts.
4. **A database job wakes the retry worker every minute** while anything is due. Waits between tries grow from 1 to 2, 4, then 8 minutes.
5. **Every attempt checks the membership system before creating.** If an earlier attempt created the member but its reply was lost, the retry links that member instead of creating a duplicate.
6. **Alerts:** the first failure raises a warning, and anything still pending after 3 minutes raises a critical alert. Both show on the page and go to Slack through n8n.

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
| n8n or Slack unreachable | The alert is still recorded and shown. Forwarding never blocks or fails anything. |

## Design decisions

- **The database is the source of truth, not the membership system.** We never depend on an outside system to remember that someone paid.
- **Fixed rules, not AI, decide what happens.** Retries, duplicate checks and alerts are plain logic you can test and predict.
- **Retries run inside Supabase (pg_cron + pg_net),** so recovery doesn't depend on a laptop or a separate server being on. n8n is used where it fits best: routing alerts to Slack.
- **No admin keys in the app.** Visitors use anonymous Supabase sessions with row-level security. Server code without a visitor (webhook, worker, membership API) uses the public key plus a shared secret that unlocks only the few database functions it needs.
- **The fake membership system doesn't stop duplicates on its own,** like most real membership software. Preventing them is our job.

### What changes in production

- Stripe Checkout and Stripe's webhook signature check in place of the simulated payment.
- The gym's real membership API, or a browser automation where it has no API, behind the same "check, then create" client.
- Real emails or SMS for the temporary pass and access details.
- A 30-minute stale threshold, and alerts routed by severity.

## Security and privacy

- Card details never touch this system. Only the payment provider handles them.
- Secrets live in environment variables and `gym.settings`, never in code.
- Each visitor sees only their own session's data (row-level security, tested).
- Visitors' IP addresses are only stored as salted hashes, for the daily demo limit.

## Tests

11 tests run against a real local Supabase (Postgres, auth, row-level security) with this repo's migrations. They cover: invalid signatures, repeated and simultaneous webhooks, recovery after an outage, no early retries, the stale alert firing once, giving up after 8 attempts, the flaky case with no duplicate, one worker per signup, wrong secrets, and visitors' data staying private. GitHub Actions runs them on every push, with typecheck, lint and a production build.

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

Open http://localhost:3000. The database job reaches your dev server at `host.docker.internal:3000`.

## Project layout

| Path | What's in it |
|---|---|
| `supabase/migrations/` | Tables, row-level security, the secret-checked functions, and the background jobs |
| `lib/signup/worker.ts` | Payment webhook handling and the retry worker |
| `lib/signup/membership.ts` | The fake membership system and the client that talks to it |
| `app/api/` | Webhook, retry worker and fake membership API endpoints |
| `app/demo/` | The demo page |
| `n8n/signup-alerts.json` | The n8n workflow that posts alerts to Slack |
| `tests/` | The tests |

## Built with

Next.js 16, React 19, TypeScript, Tailwind CSS 4, shadcn/ui, Supabase (Postgres, Auth, row-level security, pg_cron, pg_net), n8n, Slack, Vitest, GitHub Actions and Vercel. Built with Claude Code.
