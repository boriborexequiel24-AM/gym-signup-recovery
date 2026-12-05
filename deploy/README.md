# Deploying the demo

How the live demo at https://gym-signup-recovery.vercel.app is set up. It shares
one hosted Supabase project with other demos, so everything here lives in its own
`gym` schema and nothing outside it is changed.

Files ending in `.local.*` hold real secrets. They are gitignored and generated on
this machine; never commit or paste them anywhere else.

| File | What it is |
|---|---|
| `1-check-shared-project.sql` | Read-only check of the shared project, run first |
| `2-gym-migrations.local.sql` | All of `supabase/migrations/` in one transaction |
| `3-gym-settings.local.sql` | The live `gym.settings` rows (secrets, URLs) |
| `vercel-env.local.txt` | Environment variables for Vercel |
| `n8n-webhook-secret.local.txt` | The value n8n checks on incoming calls |

## 1. Check the shared project

In the Supabase dashboard of the shared project: SQL Editor, new query, paste
`1-check-shared-project.sql`, run.

The demo needs anonymous sign-ins, and an anonymous visitor gets the
`authenticated` role. The check lists anything outside `gym` and Supabase's
system schemas (`public`, `leads`, `ops`, `crm`, `storage` and any others) that
`authenticated` can reach but `anon` cannot: exactly what anonymous sign-ins
open up to anyone.

- Steps 2 to 4 should return no rows. Step 1 shows whether `gym` exists yet.
- Step 5 only says whether `pg_cron` and `pg_net` are already installed. Either is fine.

If steps 2 to 4 return anything, stop and look at each one before going on.

On the shared project, step 2 lists the CRM demo's `crm` tables. Those are
expected: every policy there limits a visitor to their own sandbox
(`crm.current_sandbox_id()`, tied to `auth.uid()`), and the CRM demo's cleanup
only deletes its own anonymous users, as this demo's does. Checked 2026-12-05.
Anonymous sign-ins were already on for that demo.

## 2. Create the gym schema

Paste `2-gym-migrations.local.sql` into a new query and run it. It is one
transaction, so it either all goes in or nothing does. It creates:

- The `gym` schema and its tables (signups, checkouts, events, alerts, outbox,
  the fake membership system's records, demo sessions), all with row level
  security on.
- Functions the app calls. Each one checks a shared secret or the visitor's own
  demo session, and execute is revoked from everyone else.
- Four `pg_cron` jobs: wake the retry worker, raise "still pending" alerts,
  send "finish joining" reminders (every minute), and delete expired demo
  sessions (hourly). The cleanup only deletes anonymous users made by this demo.
- Triggers that post warnings to Slack and email copies to Gmail through n8n,
  with a secret header.

It also runs `create extension if not exists` for `pg_cron` and `pg_net`.

## 3. Add the live settings

Paste `3-gym-settings.local.sql` and run it. The last line shows the settings
back, with secrets shown only as "(set)".

## 4. Expose the schema

Project Settings, Data API, Exposed schemas: add `gym`. Save.

## 5. Turn on anonymous sign-ins

Only after step 1 came back clean. Authentication, Sign In / Providers, turn on
"Allow anonymous sign-ins". Save.

Supabase limits anonymous sign-ins per IP (30 an hour by default, under Rate
Limits). The demo limits itself further: 5 demo sessions per network per day.

## 6. Slack

In the demo workspace, create the channel `#wattlebrook-alerts`. Then at
api.slack.com/apps: Create New App, From a manifest, pick the same workspace,
and paste:

```json
{
  "display_information": {
    "name": "Wattlebrook alerts",
    "description": "Signup alerts from the Wattlebrook Fitness demo",
    "background_color": "#1f2933"
  },
  "features": {
    "bot_user": { "display_name": "Wattlebrook alerts", "always_online": true }
  },
  "oauth_config": {
    "scopes": { "bot": ["chat:write"] }
  },
  "settings": {
    "org_deploy_enabled": false,
    "socket_mode_enabled": false,
    "token_rotation_enabled": false
  }
}
```

Install to Workspace, then type `/invite @Wattlebrook alerts` in the channel.
The bot token (`xoxb-...`, under OAuth & Permissions) goes into an n8n Slack
credential named "Wattlebrook Slack bot".

## 7. n8n

Two new workflows, both checking the `X-Webhook-Secret` header with a Header
Auth credential named "Wattlebrook webhook secret":

- **Wattlebrook | Signup alerts**: webhook `wattlebrook-signup-alerts`, posts to
  Slack `#wattlebrook-alerts` with the Wattlebrook bot.
- **Wattlebrook | Email copies**: webhook `wattlebrook-email-copies`, sends a
  copy through Gmail to one fixed address, ignoring any address in the call.
  Kept inactive unless real emails are wanted: an inactive webhook simply
  drops the call, and the demo still shows every email on screen.

The exported workflows are in `../n8n/`, with no server address or IDs. After
importing them, pick the right credential on each webhook, Slack and Gmail node
(n8n links credentials by type on import, not by name), and set the Gmail
node's recipient in place of `you@example.com`.

## 8. Vercel

The project was created with the Vercel CLI from this folder:

```
vercel login
vercel link --yes --project gym-signup-recovery
```

That detects Next.js and connects the GitHub repo, so each push to `main`
deploys. Before the first deploy, paste the contents of `vercel-env.local.txt`
into the project's Environment Variables (Production). The dashboard's "Import
Git Repository" does the same job if the CLI isn't there.

If the address Vercel gives is not `gym-signup-recovery.vercel.app`, change
`app_url` in `gym.settings` and `APP_URL` in Vercel to match.

## Turning it off

- Stop the jobs: `select cron.unschedule(jobname) from cron.job where jobname like 'gym-%';`
- Stop forwarding to n8n: deactivate both workflows, or delete the
  `alert_webhook_url` and `email_webhook_url` settings.
