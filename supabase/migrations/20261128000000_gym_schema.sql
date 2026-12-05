-- Wattlebrook Fitness signup recovery demo. Everything lives in its own schema
-- so it never touches the other demos in the shared Supabase project.

create schema if not exists gym;

-- Visitors are anonymous Supabase users, so they arrive as `authenticated`.
-- Server code without a visitor session (the payment webhook, the retry
-- worker and the fake membership API) arrives as `anon` and may only call the
-- secret-checked functions in the next migration.
grant usage on schema gym to anon, authenticated, service_role;

-- service_role is only used by tests and by the operator, never by the app.
alter default privileges in schema gym grant all on tables to service_role;
alter default privileges in schema gym grant all on functions to service_role;
alter default privileges in schema gym grant all on sequences to service_role;

-- Private settings: the shared secrets and the app's address for the retry job.
-- Nobody but the functions below (and the operator) can read them.
create table gym.settings (
  name text primary key,
  value text not null
);
alter table gym.settings enable row level security;

-- Each visitor gets one private demo session for 24 hours. It also holds the
-- state of the visitor's fake membership system: up, down or flaky.
create table gym.sandboxes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  membership_mode text not null default 'up' check (membership_mode in ('up', 'down', 'flaky')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
alter table gym.sandboxes enable row level security;

-- Salted hashes of visitors' networks, for the daily demo limit.
create table gym.sandbox_openings (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  opened_at timestamptz not null default now()
);
create index sandbox_openings_recent on gym.sandbox_openings (ip_hash, opened_at);
alter table gym.sandbox_openings enable row level security;

-- Our own record of every paid signup: the source of truth. It is written
-- before the membership system is called, so a payment is never lost, and the
-- payment ID is unique, so a repeated webhook can never create a second one.
create table gym.signups (
  id uuid primary key default gen_random_uuid(),
  sandbox_id uuid not null references gym.sandboxes (id) on delete cascade,
  payment_id text not null unique,
  name text not null check (length(name) between 1 and 80),
  email text not null check (length(email) between 3 and 120),
  plan text not null check (plan in ('casual', 'standard', 'annual')),
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'pending' check (status in ('pending', 'complete', 'needs_attention')),
  temp_pass text not null,
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  member_number text,
  door_code text,
  last_error text,
  stale_alerted boolean not null default false,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index signups_by_sandbox on gym.signups (sandbox_id, created_at desc);
create index signups_due on gym.signups (next_attempt_at) where status = 'pending';
alter table gym.signups enable row level security;

-- What happened to each signup, step by step.
create table gym.events (
  id bigint generated always as identity primary key,
  sandbox_id uuid not null references gym.sandboxes (id) on delete cascade,
  signup_id uuid references gym.signups (id) on delete cascade,
  kind text not null,
  detail text not null,
  created_at timestamptz not null default now()
);
create index events_by_sandbox on gym.events (sandbox_id, id desc);
alter table gym.events enable row level security;

-- Alerts for the team. Warnings and critical alerts are also sent to n8n.
create table gym.alerts (
  id bigint generated always as identity primary key,
  sandbox_id uuid not null references gym.sandboxes (id) on delete cascade,
  signup_id uuid references gym.signups (id) on delete cascade,
  level text not null check (level in ('info', 'warning', 'critical')),
  kind text not null,
  message text not null,
  created_at timestamptz not null default now()
);
create index alerts_by_sandbox on gym.alerts (sandbox_id, id desc);
alter table gym.alerts enable row level security;

-- The fake membership system's own records. In real life this is the gym's
-- membership software, a separate system we don't control. It does NOT stop
-- duplicate members on its own, which is why the app checks before creating.
create table gym.membership_members (
  id uuid primary key default gen_random_uuid(),
  sandbox_id uuid not null references gym.sandboxes (id) on delete cascade,
  member_number text not null unique,
  door_code text not null,
  external_ref text not null,
  name text not null,
  email text not null,
  plan text not null,
  created_at timestamptz not null default now()
);
create index membership_members_lookup on gym.membership_members (sandbox_id, external_ref);
alter table gym.membership_members enable row level security;

-- The signed-in visitor's live demo session, or null. Every policy below
-- compares against this, so an expired session shows nothing even before the
-- cleanup job removes it.
create function gym.current_sandbox_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from gym.sandboxes where user_id = auth.uid() and expires_at > now()
$$;
revoke execute on function gym.current_sandbox_id() from public;
grant execute on function gym.current_sandbox_id() to authenticated;

-- Visitors can read their own session's rows and nothing else. They never
-- write tables directly: every change goes through a function.
create policy "Visitors see their own session" on gym.sandboxes
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Visitors see their own signups" on gym.signups
  for select to authenticated using (sandbox_id = (select gym.current_sandbox_id()));
create policy "Visitors see their own events" on gym.events
  for select to authenticated using (sandbox_id = (select gym.current_sandbox_id()));
create policy "Visitors see their own alerts" on gym.alerts
  for select to authenticated using (sandbox_id = (select gym.current_sandbox_id()));
create policy "Visitors see their own membership records" on gym.membership_members
  for select to authenticated using (sandbox_id = (select gym.current_sandbox_id()));

grant select on gym.sandboxes, gym.signups, gym.events, gym.alerts, gym.membership_members to authenticated;
