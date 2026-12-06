# Plan: Wattlebrook Fitness signup demo

Agreed with Zeki on 2026-12-05, after a full design interview.

## Goal

A public, working demo of the hiring company's first priority, sent as a follow-up to the job
application already sent. Their post: "We're moving membership signup onto our own website so new
members can join and pay in minutes. Our web developer builds the pages; you'll build everything
behind them." Their automation question asks what happens when a member pays but the membership
system is down for 10 minutes. This demo answers it with something they can click.

It has two halves in one app:

- **The web developer's side:** a gym website for Wattlebrook Fitness (fictional, 8 clubs in NSW).
- **Our side:** everything behind the signup. Payment, member record, access details, alerts,
  retries, and follow-up for people who don't finish.

## Scope

### Website
- Pages: Home, Memberships (three plans in AUD), Clubs (8 NSW locations), Join, FAQ.
- No class timetable, no member login.
- Design skills: `design-taste-frontend` leads, `mobile-native` for the join flow, `break-ui` for
  worst-case data. Not `impeccable` or `ui-ux-pro-max` (they'd fight the lead skill).
- A fresh look replaces the Nov 28 orange and green theme. The existing signup screens move to it.
- Free-licence Unsplash photos, credited in the footer. Each download is listed (file, source,
  size) and approved by Zeki first.
- Every page is marked as a demo.

### Backend
- Stripe hosted Checkout in test mode, plus the existing simulated payment as a fallback when
  Stripe keys aren't set.
- Signup saved first, keyed on the payment ID. Temporary pass when the membership system is down.
- Retries every minute (1, 2, 4, then 8 minute gaps, 8 attempts max), each one "check, then create".
- Alerts to `#wattlebrook-alerts` through a new n8n workflow.
- Unfinished signups: our own timer marks "started checkout, not paid" and sends a "finish joining"
  message (2 minutes in the demo, a few hours in production). Stripe's `checkout.session.expired`
  is the backup. A late payment cancels the follow-up.
- Emails (welcome, temporary pass, access details, follow-up) show in an on-screen outbox. One
  switch sends real emails through n8n's Gmail node, only ever to Zeki's own address, for the Loom.

### How it's shown
- A floating "Demo controls" panel on Join sets the membership system to up, down or flaky.
- A `/staff` dashboard shows signups, retries, alerts and membership system health. Each visitor
  sees only their own session. No login.

### Where it runs
- The shared Supabase project, in its own `gym` schema. Never `public`, `leads` or `ops`.
- Migrations run through the Supabase connector, each shown to Zeki first. If the connector can't
  reach the project, Zeki runs them by hand in the SQL Editor.
- Zeki's existing n8n and Slack. New workflow and channel only.
- Vercel production, from a public GitHub repo. Pushed only when Zeki says so.

## Phases

Each phase gets its own branch and pull request, and stops for Zeki's review.

| # | Phase | What's in it |
|---|---|---|
| 1 | Baseline | Docker, the 11 tests, first commit, `CLAUDE.md`, this plan, workspace `CLAUDE.md` entry |
| 2 | Stripe | Test-mode Checkout and webhook, simulated fallback kept |
| 3 | Website | New look, one-page gym site plus `/join`, photos |
| 4 | Join flow | Demo controls panel, outbox, unfinished-signup follow-up |
| 5 | Staff dashboard | `/staff`, then a `break-ui` pass across the site |
| 6 | Deploy | `gym` schema on Supabase, n8n workflows, Slack channel, Vercel production |
| 7 | Wrap-up | Loom script in `docs/`, short follow-up reply in the application thread |

Phase 1 is committed straight to `main`, since a repo needs a first commit before it can have
branches. Every later phase goes through a branch and pull request.

## What Zeki does

- Creates a free Stripe account and pastes its test keys into `.env.local`.
- Approves each photo download, each hosted migration and each push.

## Decisions

| Date | Decision | Reason |
|---|---|---|
| 2026-12-05 | Build on the Nov 28 code instead of starting over | It already covers the outage scenario, with tests |
| 2026-12-05 | One Next.js app with a clear line between site and backend | Mirrors their split without doubling the deploy setup |
| 2026-12-05 | Stripe hosted Checkout in test mode, simulated fallback kept | Card details never touch the app, and Stripe is on their list |
| 2026-12-05 | Own timer for unfinished signups, Stripe expiry as backup | Stripe Checkout can't expire sooner than 30 minutes |
| 2026-12-05 | Emails go to an on-screen outbox, real sending only to Zeki | A public demo must not email addresses visitors type in |
| 2026-12-05 | Fictional Wattlebrook Fitness with 8 NSW clubs | Mirrors their setup without using their brand |
| 2026-12-05 | Shared Supabase project, `gym` schema only | Free plan limit, and the code already assumes it |
| 2026-12-05 | Local Supabase ports moved from 553xx to 443xx | Windows reserved 55252 to 55351, so Docker couldn't bind them and every test failed |
| 2026-12-05 | First commit straight to `main`, later phases by pull request | A repo needs a first commit before it can have branches |
| 2026-12-05 | One-off first-week Stripe payment, not a subscription | A public demo would pile up test subscriptions that renew forever; the recovery logic is the same |
| 2026-12-05 | The Checkout session ID is the payment ID | It's unique per signup and present on every Checkout event |
| 2026-12-05 | Live Stripe keys are refused in code | The public demo must never be able to take a real payment |
| 2026-12-05 | Stripe webhook: database errors return 500, unfixable cases return 200 | Stripe retries non-2xx for three days, which is what we want only when a retry can help |
| 2026-12-05 | Wrong amount, currency or plan returns 400 and saves nothing | Stripe signed it, so it means a setup mistake; the failed delivery shows in Stripe's dashboard |
| 2026-12-05 | Signup limit checked before opening Checkout too | Nobody should pay on Stripe for a signup the demo would refuse |
| 2026-12-05 | "Replay webhook" stays simulated, also for Stripe payments | It shows a repeated delivery being ignored; real resends come from Stripe's dashboard |
| 2026-12-05 | The gym site is one page (clubs, memberships, inside, FAQ) plus `/join`, not five pages | The design skill builds a place as one page of screens; every planned page is a section on it |
| 2026-12-05 | The gym site is static HTML in `public/`, served at `/` by a Next rewrite | It is the web developer's side, kept apart from the Next app; the design kit loads as plain files |
| 2026-12-05 | The old demo landing moved from `/` to `/join` | `/` is now the gym site; phase 4 rebuilds `/join` as the real join flow |
| 2026-12-05 | Photos are Wikimedia Commons stand-ins, not Unsplash | Commons gave free-licence gym photos with clear credits; all 12 credited on `credits.html` |
| 2026-12-05 | Look dealt by the design skill: olive on bone, Bricolage Grotesque and Figtree, square photos | The skill deals the look so it isn't picked by taste; olive reads as a gym floor, not neon |
| 2026-12-05 | One moment (the FAQ photo develops), not two | The skill gives two only to pages of eight sections or more; this one has five |
| 2026-12-05 | Plans renamed No lock-in, 6 months, 12 months at $23.95, $19.95, $16.95 a week | Matches the site; the database ids (casual, standard, annual) stay so no migration is needed |
| 2026-12-05 | Every page says the gym is fictional in its footer, not in a banner | One plain line keeps it honest without covering the site |
| 2026-12-05 | Member emails are written by the database at the moment things happen | One place decides each email, so a repeated webhook or retry never sends a second one |
| 2026-12-05 | A simulated payment page at `/join/pay/<id>` when Stripe keys aren't set | Visitors need a page to leave without paying, or the "finish joining" email can't be shown |
| 2026-12-05 | The reminder job runs in the database every minute (pg_cron) | It fires even when nobody has the site open, like the retry job |
| 2026-12-05 | The checkout is saved before the payment page opens | The reminder timer needs a record even if the visitor never comes back |
| 2026-12-05 | Real email forwarding goes only to `email_real_to` in `gym.settings`, never the typed address | A public demo must not email strangers; set up in phase 6 |
| 2026-12-05 | One email per step: welcome, temporary pass, access details, finish joining, team follow-up | Each tells the member something new; a second failed retry sends nothing |
| 2026-12-05 | Demo controls float over the join pages, open on wide screens, a closed bottom sheet on phones | Reviewers see them at once, and on a phone they would cover the form |
| 2026-12-05 | `/demo` keeps the records, alerts and log but no join form | The join form lives at `/join`; phase 5 replaces `/demo` with the staff dashboard |
| 2026-12-06 | `/demo` became `/staff`, with a permanent redirect | The plan named the staff dashboard `/staff`; old links keep working |
| 2026-12-06 | Membership system health is read from our own calls, not a health check | Most membership software has no health endpoint; every attempt already leaves an event |
| 2026-12-06 | One "finish joining" reminder per person, not per checkout | Leaving and coming back made a second checkout, so a member who then paid still got the first one's reminder |
| 2026-12-06 | The newest checkout carries the reminder timer | Coming back restarts the clock, which is what a member expects |
| 2026-12-06 | The demo controls start closed on `/staff`, remembered per page | Open, they cover the health panel |
| 2026-12-06 | Worst-case fixtures and a data toggle, dev only, kept in the repo | The break-ui pass's regression test; the production build drops the toggle |
| 2026-12-06 | Grids holding typed text get a real column template, and text wraps with `overflow-wrap: anywhere` | One long name or Stripe ID otherwise widened the whole page on a phone |
| 2026-12-06 | Name and email wrap in full on the payment page instead of truncating | It's where the member checks what they typed |
| 2026-12-06 | The activity log shows 12 steps, the rest behind "Show older steps" | 60 steps made the staff page several screens tall |
| 2026-12-05 | Hosted SQL is run by hand in the Supabase SQL Editor, from files in `deploy/` | The Supabase connector can't reach the shared project, and there is no database password here |
| 2026-12-05 | The migrations go to the hosted project as one transaction | A half-applied schema on a shared project is worse than none |
| 2026-12-05 | A read-only check of the shared project runs before anonymous sign-ins are relied on | An anonymous visitor gets the `authenticated` role, so anything open to signed-in users elsewhere opens to anyone |
| 2026-12-05 | The CRM demo's `crm` tables, listed by that check, are accepted | Every policy limits a visitor to their own sandbox, and its cleanup only deletes its own anonymous users |
| 2026-12-05 | The database's calls to n8n carry a shared secret (`X-Webhook-Secret`) | Without it, anyone who learned a webhook address could post fake alerts to Slack |
| 2026-12-05 | The email-copy workflow has its recipient fixed and ignores `to` in the call | Even a forged call can only reach Zeki's own inbox |
| 2026-12-05 | Email copies stay off unless wanted; switching the n8n workflow on or off is the switch | An inactive webhook drops the call, and the demo still shows every email on screen |
| 2026-12-05 | Alerts go to `#wattlebrook-alerts` through a new "Wattlebrook alerts" Slack app | Each demo has its own bot and channel, so one can be removed without touching the others |
| 2026-12-05 | The alert workflow escapes `& < >` and caps the message at 600 characters | Alert text can include a name a visitor typed |
| 2026-12-05 | Email copies go to the Gmail account the n8n credential already uses | Real sending only to Zeki, with no new Gmail setup |
| 2026-12-05 | Repo `gym-signup-recovery`, public, `main` fast-forwarded to phase 6 and pushed with the phase branches | One clean history for reviewers, each phase still visible as a branch |
| 2026-12-05 | Vercel project created and linked with the Vercel CLI; environment variables pasted by Zeki | Linking needs no secrets; the secrets are entered by their owner |
| 2026-12-05 | The n8n workflow exports in the repo have no server address or IDs, and the recipient is `you@example.com` | The repo is public |
| 2026-12-05 | The Loom runs about 5 minutes: the live outage demo first, then how it was built and three things the agent got wrong | Their post asks for 5 to 10 minutes, including what the agent got wrong and how it was fixed |
| 2026-12-05 | The three mistakes shown: the double reminder, the n8n calls without a secret, the Slack channel in the wrong workspace | All three really happened in this build, and each was caught by testing, review or checking |
| 2026-12-05 | The Loom starts the unpaid checkout first and checks recovery after the replay | The database jobs run once a minute, so this order means nobody waits on screen |
| 2026-12-05 | The follow-up is a short reply in the application email thread, opening "Hi there" | The subject stays AUTOMATION BUILDER, and no contact name is known |
| 2026-12-05 | The Loom and email don't mention CI | The GitHub Actions workflow hasn't run on GitHub yet, so it can't be claimed |
| 2026-12-05 | GitHub Actions turned on, the Supabase CLI pinned to 3.5.0 in CI, and a CI line added to the Loom | Actions was off for the account; "latest" hit GitHub's API rate limit; once CI passed it could be shown |
| 2026-12-05 | Motion is CSS only (transitions, `@starting-style`, keyframes), no motion library | Every effect here is a fade, slide or roll that CSS runs on the compositor; a library would add weight for nothing |
| 2026-12-05 | Live-update motion waits for `html[data-live]`, set two frames after each page load | Only what changes while you watch moves; a dashboard never animates every row on first load |
| 2026-12-05 | The welcome page, plan cards and digit roll play once on load | They're seen once per signup, which is where a bit of delight belongs |
| 2026-12-05 | Staff rows wash in their status colour when their state changes (keyed on status) | A recovery or a reminder shows up on the dashboard without anyone hunting for it |
| 2026-12-05 | No count-up on the staff tiles, no scroll effects on the gym site, no motion on frequent controls beyond the existing press | The tiles are numbers people read; the gym site already has its entrance; frequent controls would feel slow |
| 2026-12-05 | Press feedback now transitions `scale`, not `transform` | Tailwind 4's `active:scale-*` sets the `scale` property, so the old transition snapped instead of easing |
| 2026-12-05 | Reduced motion keeps fades and drops all movement and growth | Changes stay noticeable without anything sliding or scaling |
| 2026-12-06 | Four 21st.dev components rebuilt for the gym homepage in plain CSS and JS (`public/assets/home/`), not pasted as React | The gym site is static HTML; rebuilding keeps it fast and in the olive-on-bone look |
| 2026-12-06 | Hero: the photo opens from a framed card to full screen on scroll, the headline parts left and right | One strong, photo-led moment instead of a static block |
| 2026-12-06 | A two-row ticker under the hero (facts one way, the eight clubs the other), faster while scrolling | Adds energy that suits a gym; it repeats facts already on the page, so it's hidden from screen readers |
| 2026-12-06 | The inside photos scattered around the words with their own drift; a swipe strip under 900px | Breaks the flat grid without adding new content |
| 2026-12-06 | Memberships get an "A week / A fortnight" switch with rolling digits | Fortnightly prices are how many Australian gyms quote; the switch is display only, billing stays weekly |
| 2026-12-06 | Scroll-linked motion uses CSS scroll-driven animations only; other browsers and reduced motion get the finished layout | No scroll-jacking script, and nothing breaks where it isn't supported |
| 2026-12-06 | Shaders, 3D carousels, map cards, testimonials and before-and-after sliders left out | Wrong tone for a local gym, or they'd need fake reviews or a map provider |
| 2026-12-06 | Club hours stack day over time from 1024 to 1279px | The half-width club card squeezed "6am to 9pm" onto three lines |
| 2026-12-06 | Palette changed from olive on bone to steel and orange: ground `#eeeeeb`, ink `#1c1d1f`, buttons `#c2501b` with white text, accent and footer band `#a8421a`, dark bands near-black with orange `#e0662c` | The design kit files gyms with yoga and spas; a 24/7 strength gym reads better in concrete grey and safety orange, and three design skills agreed on orange |
| 2026-12-06 | The join flow and staff dashboard take the same palette; status colours unchanged | The signup is reached from the site, so they must match; status colours already pass 4.5:1 on the new grey |
| 2026-12-06 | Orange for small text is the deeper `#a8421a` (5.2:1); `#c2501b` only fills buttons (4.7:1 with white) | The brighter orange is 4.05:1 on the grey, below AA for small text |
| 2026-12-06 | The Loom script and follow-up email moved out of the repo into `private/`, which git ignores | They are notes for Zeki only, and the repo is public: a reviewer could read the script and the email before receiving them |
| 2026-12-06 | Git history rewritten to drop the Loom script and follow-up email from every commit, then force-pushed (backup bundle kept outside the repo) | Moving them to `private/` left full copies in old commits of a public repo; GitHub Support has to purge the copies still held by PRs #1 to #4 |
