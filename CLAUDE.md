# Gym Signup (Wattlebrook Fitness)

## Overview
A portfolio demo by Exequiel (Zeki), built as a follow-up to a job application for an AI Automation
Engineer role at an Australian group with 8 gyms in NSW. It builds their first priority end to end:
online membership signup, with a gym website in front and everything behind it (payment, member
record, access details, follow-up for people who don't finish), and it survives the membership
system being down.

Wattlebrook Fitness is fictional. Never use the hiring company's name or branding.

## Status
Plan agreed 2026-12-05. Full plan, decisions and phases in [docs/PLAN.md](docs/PLAN.md).

| Phase | State |
|---|---|
| 1. Baseline | Done 2026-12-05: 11 tests pass, typecheck, lint and build clean, first commit on `main` |
| 2. Stripe test mode | Code done 2026-12-05 on `phase-2/stripe`: Checkout, webhook, simulated fallback, 21 tests pass. Not yet tried against a real Stripe account (needs Zeki's test keys and the Stripe CLI). |
| 3. Website | Done 2026-12-05 on `phase-3/website`: one-page gym site in `public/` at `/`, old landing moved to `/join`, design skill gate PASS, 21 tests pass. Photos are Commons stand-ins. |
| 4. Join flow, outbox, follow-up | Not started |
| 5. Staff dashboard, stress test | Not started |
| 6. Deploy | Not started |
| 7. Loom script, follow-up email | Not started |

## How things work
- One Next.js app. The gym website is the web developer's side: static HTML in `public/`
  (`index.html`, legal pages, the design kit in `public/assets/`), served at `/` by a rewrite in
  `next.config.ts`. `lib/signup/`, `app/api/` and `supabase/` are the backend side. Keep that line clear.
- The site was built with the `design-taste-frontend` skill. Its working files live in
  `.taste-skill/` (gitignored). Re-run its checks after changing `public/index.html`.
- Plan prices live in two places: `lib/signup/types.ts` (`PLANS`) and the Memberships section of
  `public/index.html`. Change both together.
- Our database is the source of truth, not the membership system. The payment webhook saves the
  signup first (unique payment ID), then tries the membership system. A pg_cron job retries.
- Every create in the membership system is "check, then create", so retries never duplicate.
- Tests run against a real local Supabase: `npm run db:start`, then `npm test`. Docker Desktop
  must be running. Local ports are 443xx: they don't clash with other projects, and they sit below
  the range Windows reserves for Hyper-V (the old 553xx ports were blocked by it).
- Hosted: the shared Supabase project, in its own `gym` schema only.

## Conventions
- Work in phases, each on its own branch with a pull request. Stop after each phase for Zeki's
  review. Push only when Zeki asks.
- Never create, change or clean up anything in the `public`, `leads` or `ops` schemas of the
  shared Supabase project. Only `gym`.
- Show each migration to Zeki before running it on the hosted project.
- Never touch existing n8n workflows (other demos or Zeki's client workflows). New workflows only.
- Never set `retryOnFail` on a node that calls a paid API.
- Card details never touch this app (Stripe hosted Checkout only). No admin keys in the app.
- Public demo emails go to an on-screen outbox. Real sending only to Zeki's own address.
- Only fake data. Never commit secrets; use `.env.local` and `.env.example`.
- Write every decision in `docs/PLAN.md` with a date and a one-line reason.
- Never use em dashes in anything written for this project.

## Environment
Windows 11, PowerShell and Git Bash. Node 24, Docker Desktop, Supabase CLI (scoop). Git repo on
`main`, with git name/email set for this repo only. No remote yet.
