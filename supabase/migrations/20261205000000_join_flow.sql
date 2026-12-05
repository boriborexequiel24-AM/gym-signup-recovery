-- Phase 4: the join flow's own records.
--   gym.checkouts  someone started paying (a payment page was opened for them)
--   gym.outbox     every email the demo would send, shown on screen instead
-- And the "finish joining" follow-up: a checkout still unpaid after
-- `follow_up_after_seconds` (2 minutes in the demo) gets one reminder email,
-- written by a database job. A payment that arrives first cancels it. Stripe's
-- checkout.session.expired event is the backup (Stripe can't expire a Checkout
-- page sooner than 30 minutes, which is why our own timer leads).
--
-- Emails are written by the database at the moment things happen (payment
-- saved, member created, retries given up), so no code path can skip one.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table gym.checkouts (
  id uuid primary key default gen_random_uuid(),
  sandbox_id uuid not null references gym.sandboxes (id) on delete cascade,
  -- The payment ID the webhook will carry: a simulated pay_... or Stripe's cs_...
  payment_ref text not null unique,
  name text not null check (length(name) between 1 and 80),
  email text not null check (length(email) between 3 and 120),
  plan text not null check (plan in ('casual', 'standard', 'annual')),
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'open' check (status in ('open', 'paid', 'expired')),
  follow_up_at timestamptz not null,
  follow_up_sent_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index checkouts_by_sandbox on gym.checkouts (sandbox_id, created_at desc);
create index checkouts_follow_up_due on gym.checkouts (follow_up_at)
  where status = 'open' and follow_up_sent_at is null;
alter table gym.checkouts enable row level security;

create table gym.outbox (
  id bigint generated always as identity primary key,
  sandbox_id uuid not null references gym.sandboxes (id) on delete cascade,
  signup_id uuid references gym.signups (id) on delete cascade,
  checkout_id uuid references gym.checkouts (id) on delete cascade,
  kind text not null check (kind in ('welcome', 'temporary_pass', 'access_details', 'finish_joining', 'team_follow_up')),
  -- The address the visitor typed. Shown on screen only: never emailed.
  to_email text not null,
  subject text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index outbox_by_sandbox on gym.outbox (sandbox_id, id desc);
alter table gym.outbox enable row level security;

create policy "Visitors see their own checkouts" on gym.checkouts
  for select to authenticated using (sandbox_id = (select gym.current_sandbox_id()));
create policy "Visitors see their own emails" on gym.outbox
  for select to authenticated using (sandbox_id = (select gym.current_sandbox_id()));
grant select on gym.checkouts, gym.outbox to authenticated;

-- ---------------------------------------------------------------------------
-- Helpers (internal: no role may call them directly)
-- ---------------------------------------------------------------------------

create function gym.money(cents integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select '$' || to_char(cents / 100.0, 'FM999990.00')
$$;
revoke execute on function gym.money(integer) from public;

-- "2 min", "45 sec", "3 h": for event lines.
create function gym.duration_text(seconds integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when seconds < 60 then seconds || ' sec'
    when seconds < 3600 then round(seconds / 60.0) || ' min'
    else round(seconds / 3600.0) || ' h'
  end
$$;
revoke execute on function gym.duration_text(integer) from public;

create function gym.queue_email(
  p_sandbox_id uuid,
  p_signup_id uuid,
  p_checkout_id uuid,
  p_kind text,
  p_to text,
  p_subject text,
  p_body text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into gym.outbox (sandbox_id, signup_id, checkout_id, kind, to_email, subject, body)
  values (p_sandbox_id, p_signup_id, p_checkout_id, p_kind, p_to, p_subject, p_body);
  insert into gym.events (sandbox_id, signup_id, kind, detail)
  values (p_sandbox_id, p_signup_id, 'email_sent', format('Email "%s" sent to %s (shown in the outbox).', p_subject, p_to));
end;
$$;
revoke execute on function gym.queue_email(uuid, uuid, uuid, text, text, text, text) from public;

-- The member's email for each moment of a signup.
create function gym.email_signup(s gym.signups, p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  subject text;
  body text;
  hello text := format(E'Hi %s,\n\n', s.name);
  sign_off text := E'\n\nThe Wattlebrook team';
begin
  case p_kind
    when 'welcome' then
      subject := 'Welcome to Wattlebrook Fitness';
      body := hello || format(
        E'Your payment of %s for your first week went through, and your membership is ready.\n\n'
        'Member number: %s\nDoor code: %s\n\n'
        'Your door code opens all eight clubs, any hour.', gym.money(s.amount_cents), s.member_number, s.door_code) || sign_off;
    when 'temporary_pass' then
      subject := 'You''re in: your temporary pass';
      body := hello || format(
        E'Your payment of %s went through and you''re in. Your member card is still being set up, so here is a pass you can use today:\n\n'
        'Temporary pass: %s\n\n'
        'Show it at the front desk of any club. Your member number and door code follow by email shortly.',
        gym.money(s.amount_cents), s.temp_pass) || sign_off;
    when 'access_details' then
      subject := 'Your member number and door code';
      body := hello || format(
        E'Your membership is ready.\n\nMember number: %s\nDoor code: %s\n\n'
        'Your door code opens all eight clubs, any hour. Your temporary pass stops working now that your door code is here.',
        s.member_number, s.door_code) || sign_off;
    when 'team_follow_up' then
      subject := 'We''re finishing your membership';
      body := hello || format(
        E'Our team is setting up your member card by hand and will contact you today.\n\n'
        'Your temporary pass %s keeps working until then.', s.temp_pass) || sign_off;
    else
      raise exception 'invalid_email_kind';
  end case;
  perform gym.queue_email(s.sandbox_id, s.id, null, p_kind, s.email, subject, body);
end;
$$;
revoke execute on function gym.email_signup(gym.signups, text) from public;

-- The one "finish joining" reminder for an unpaid checkout. The caller has
-- already set follow_up_sent_at, so it can never be sent twice.
create function gym.email_follow_up(c gym.checkouts, reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform gym.queue_email(c.sandbox_id, null, c.id, 'finish_joining', c.email, 'Finish joining Wattlebrook',
    format(E'Hi %s,\n\nYou started joining Wattlebrook but didn''t finish paying. Your plan is saved: %s for your first week, no joining fee.\n\n'
           'Use the link below to pick up where you left off. If you''ve changed your mind, ignore this email. We won''t send another.',
           c.name, gym.money(c.amount_cents))
    || E'\n\nThe Wattlebrook team');
  insert into gym.events (sandbox_id, kind, detail)
  values (c.sandbox_id, 'follow_up_sent',
          format('%s didn''t finish paying (%s). Sent one "finish joining" reminder.', c.name, reason));
end;
$$;
revoke execute on function gym.email_follow_up(gym.checkouts, text) from public;

-- ---------------------------------------------------------------------------
-- Checkouts
-- ---------------------------------------------------------------------------

-- Called as the visitor when they press "Continue to payment", just before
-- the payment page opens. Starts the follow-up timer.
create function gym.start_checkout(
  p_name text,
  p_email text,
  p_plan text,
  p_amount_cents integer,
  p_payment_ref text
)
returns gym.checkouts
language plpgsql
security definer
set search_path = ''
as $$
declare
  sandbox uuid := gym.current_sandbox_id();
  delay int := coalesce((select value::int from gym.settings where name = 'follow_up_after_seconds'), 120);
  c gym.checkouts;
begin
  if sandbox is null then
    raise exception 'no_sandbox';
  end if;
  if p_payment_ref is null or p_payment_ref !~ '^(pay|cs)_[A-Za-z0-9_]{6,200}$' then
    raise exception 'invalid_payment_ref';
  end if;
  if (select count(*) from gym.checkouts where sandbox_id = sandbox) >= 40 then
    raise exception 'checkout_limit_reached';
  end if;

  insert into gym.checkouts (sandbox_id, payment_ref, name, email, plan, amount_cents, follow_up_at)
  values (sandbox, p_payment_ref, trim(p_name), lower(trim(p_email)), p_plan, p_amount_cents,
          now() + make_interval(secs => delay))
  returning * into c;

  insert into gym.events (sandbox_id, kind, detail)
  values (sandbox, 'checkout_started',
          format('%s opened the payment page (%s). If they don''t pay within %s, they get one "finish joining" email.',
                 c.name, gym.money(c.amount_cents), gym.duration_text(delay)));
  return c;
end;
$$;
revoke execute on function gym.start_checkout(text, text, text, integer, text) from public;
grant execute on function gym.start_checkout(text, text, text, integer, text) to authenticated;

-- The database job: every unpaid checkout whose reminder is due gets it, once.
create function gym.send_due_follow_ups()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c gym.checkouts;
  sent integer := 0;
begin
  for c in
    update gym.checkouts k
       set follow_up_sent_at = now()
      from gym.sandboxes b
     where b.id = k.sandbox_id and b.expires_at > now()
       and k.status = 'open'
       and k.follow_up_sent_at is null
       and k.follow_up_at <= now()
    returning k.*
  loop
    perform gym.email_follow_up(c, 'reminder timer');
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;
revoke execute on function gym.send_due_follow_ups() from public;

-- Stripe's checkout.session.expired: the backup. Marks the checkout expired
-- and sends the reminder now if our own timer hasn't already.
create function gym.expire_checkout(secret text, p_payment_ref text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  c gym.checkouts;
begin
  perform gym.require_secret('worker_secret', secret);
  update gym.checkouts set status = 'expired'
   where payment_ref = p_payment_ref and status = 'open'
  returning * into c;
  if not found then
    return false;
  end if;
  insert into gym.events (sandbox_id, kind, detail)
  values (c.sandbox_id, 'checkout_expired', format('Stripe closed %s''s payment page unpaid.', c.name));
  if c.follow_up_sent_at is null then
    update gym.checkouts set follow_up_sent_at = now() where id = c.id;
    perform gym.email_follow_up(c, 'Stripe''s expiry, the backup');
  end if;
  return true;
end;
$$;
revoke execute on function gym.expire_checkout(text, text) from public;
grant execute on function gym.expire_checkout(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- record_payment: now also closes the checkout, which cancels its reminder
-- ---------------------------------------------------------------------------

create or replace function gym.record_payment(
  secret text,
  p_sandbox_id uuid,
  p_payment_id text,
  p_name text,
  p_email text,
  p_plan text,
  p_amount_cents integer
)
returns table (signup_id uuid, duplicate boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
  existing gym.signups;
  chk gym.checkouts;
begin
  perform gym.require_secret('worker_secret', secret);

  if not exists (select 1 from gym.sandboxes where id = p_sandbox_id and expires_at > now()) then
    raise exception 'no_sandbox';
  end if;

  select * into existing from gym.signups where payment_id = p_payment_id;
  if found then
    insert into gym.events (sandbox_id, signup_id, kind, detail)
    values (existing.sandbox_id, existing.id, 'webhook_duplicate',
            format('Payment webhook for %s arrived again. Ignored: this payment is already recorded, so no second signup or charge.', p_payment_id));
    return query select existing.id, true;
    return;
  end if;

  -- A public demo: cap the signups one session can make.
  if (select count(*) from gym.signups where sandbox_id = p_sandbox_id) >= 25 then
    raise exception 'signup_limit_reached';
  end if;

  insert into gym.signups (sandbox_id, payment_id, name, email, plan, amount_cents, temp_pass)
  values (p_sandbox_id, p_payment_id, p_name, lower(p_email), p_plan, p_amount_cents,
          'WB-' || lpad(floor(random() * 10000)::int::text, 4, '0'))
  on conflict (payment_id) do nothing
  returning id into new_id;

  if new_id is null then
    -- Two deliveries of the same webhook at the same moment: the other one won.
    select id into new_id from gym.signups where payment_id = p_payment_id;
    return query select new_id, true;
    return;
  end if;

  insert into gym.events (sandbox_id, signup_id, kind, detail)
  values (p_sandbox_id, new_id, 'payment_received',
          format('Payment of %s received (%s). Signup saved before contacting the membership system.',
                 gym.money(p_amount_cents), p_payment_id));

  -- The checkout this payment finishes. Paying before the reminder is due
  -- cancels it; paying after it (or after Stripe's expiry) is still welcome.
  update gym.checkouts set status = 'paid', paid_at = now()
   where payment_ref = p_payment_id and sandbox_id = p_sandbox_id and status <> 'paid'
  returning * into chk;
  if found then
    insert into gym.events (sandbox_id, signup_id, kind, detail)
    values (p_sandbox_id, new_id,
            case when chk.follow_up_sent_at is null then 'follow_up_cancelled' else 'paid_after_follow_up' end,
            case when chk.follow_up_sent_at is null
              then 'Paid before the "finish joining" reminder was due, so the reminder is cancelled.'
              else 'Paid after the "finish joining" reminder. No more reminders.'
            end);
  end if;

  return query select new_id, false;
end;
$$;

-- ---------------------------------------------------------------------------
-- finish_attempt: the member's emails replace the old "access sent" line
-- ---------------------------------------------------------------------------

create or replace function gym.finish_attempt(
  secret text,
  p_signup_id uuid,
  p_outcome text,
  p_member_number text default null,
  p_door_code text default null,
  p_error text default null
)
returns gym.signups
language plpgsql
security definer
set search_path = ''
as $$
declare
  s gym.signups;
  wait_minutes int;
  max_attempts constant int := 8;
begin
  perform gym.require_secret('worker_secret', secret);

  select * into s from gym.signups where id = p_signup_id for update;
  if not found then
    raise exception 'signup_not_found';
  end if;
  if s.status <> 'pending' then
    return s; -- Already finished by another attempt.
  end if;

  if p_outcome in ('created', 'found_existing') then
    if p_member_number is null or p_door_code is null then
      raise exception 'member_details_missing';
    end if;

    update gym.signups
       set status = 'complete', member_number = p_member_number, door_code = p_door_code,
           completed_at = now(), locked_until = null, last_error = null
     where id = s.id
    returning * into s;

    if p_outcome = 'created' then
      insert into gym.events (sandbox_id, signup_id, kind, detail)
      values (s.sandbox_id, s.id, 'member_created',
              format('Attempt %s: member %s created in the membership system.', s.attempts, p_member_number));
    else
      insert into gym.events (sandbox_id, signup_id, kind, detail)
      values (s.sandbox_id, s.id, 'duplicate_prevented',
              format('Attempt %s: checked the membership system first and found member %s already created by an earlier attempt whose reply was lost. Linked it instead of creating a duplicate.',
                     s.attempts, p_member_number));
      insert into gym.alerts (sandbox_id, signup_id, level, kind, message)
      values (s.sandbox_id, s.id, 'info', 'duplicate_prevented',
              format('Duplicate prevented for %s: the member already existed, so it was linked, not created twice.', s.name));
    end if;

    -- First try: one welcome email with everything. After a wait: the member
    -- already has their temporary pass email, so this one brings the door code.
    perform gym.email_signup(s, case when s.attempts = 1 then 'welcome' else 'access_details' end);

    if s.attempts > 1 then
      insert into gym.alerts (sandbox_id, signup_id, level, kind, message)
      values (s.sandbox_id, s.id, 'info', 'recovered',
              format('Recovered: %s''s membership was created automatically after %s attempts. No action needed.', s.name, s.attempts));
    end if;
    return s;
  end if;

  if p_outcome not in ('unavailable', 'timeout') then
    raise exception 'invalid_outcome';
  end if;

  if s.attempts >= max_attempts then
    update gym.signups
       set status = 'needs_attention', locked_until = null, last_error = p_error
     where id = s.id
    returning * into s;
    insert into gym.events (sandbox_id, signup_id, kind, detail)
    values (s.sandbox_id, s.id, 'gave_up',
            format('Attempt %s failed (%s). Stopped retrying after %s attempts. A person needs to finish this signup.', s.attempts, p_error, max_attempts));
    insert into gym.alerts (sandbox_id, signup_id, level, kind, message)
    values (s.sandbox_id, s.id, 'critical', 'needs_attention',
            format('Action needed: %s paid but their membership could not be created after %s attempts.', s.name, max_attempts));
    perform gym.email_signup(s, 'team_follow_up');
    return s;
  end if;

  wait_minutes := power(2, least(s.attempts, 4) - 1)::int;
  update gym.signups
     set next_attempt_at = now() + make_interval(mins => wait_minutes), locked_until = null, last_error = p_error
   where id = s.id
  returning * into s;

  insert into gym.events (sandbox_id, signup_id, kind, detail)
  values (s.sandbox_id, s.id, 'attempt_failed',
          format('Attempt %s failed: %s. Next try in %s min.', s.attempts,
                 case p_outcome
                   when 'timeout' then 'the membership system timed out, so the member may or may not exist. The next try checks first'
                   else coalesce(p_error, 'the membership system is unavailable')
                 end,
                 wait_minutes));

  if s.attempts = 1 then
    insert into gym.alerts (sandbox_id, signup_id, level, kind, message)
    values (s.sandbox_id, s.id, 'warning', 'membership_unavailable',
            format('Membership system didn''t respond for %s''s signup. The payment is safe and the signup will retry automatically.', s.name));
    -- The member never sees the outage: they get a pass that works today.
    perform gym.email_signup(s, 'temporary_pass');
  end if;
  return s;
end;
$$;

-- ---------------------------------------------------------------------------
-- Real emails, for the Loom only
-- ---------------------------------------------------------------------------

-- Settings (all optional; leave them unset and nothing leaves the database):
--   email_webhook_url           the n8n webhook whose Gmail node sends the email
--   email_real_to               the ONE address real emails go to (Zeki's own)
--   email_webhook_min_interval  seconds between real emails, default 60
-- The address a visitor typed is never sent anywhere: the email goes to
-- email_real_to, with the demo recipient left out.
create function gym.forward_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  url text := (select value from gym.settings where name = 'email_webhook_url');
  real_to text := (select value from gym.settings where name = 'email_real_to');
  min_gap interval := make_interval(secs => coalesce(
    (select value::int from gym.settings where name = 'email_webhook_min_interval'), 60));
begin
  if url is null or real_to is null then
    return new;
  end if;
  if exists (select 1 from gym.outbox o where o.id <> new.id and o.created_at > now() - min_gap) then
    return new;
  end if;
  begin
    perform net.http_post(
      url := url,
      body := jsonb_build_object(
        'source', 'wattlebrook-signup-demo',
        'to', real_to,
        'kind', new.kind,
        'subject', new.subject,
        'body', new.body,
        'created_at', new.created_at
      ),
      headers := jsonb_build_object('Content-Type', 'application/json'),
      timeout_milliseconds := 5000
    );
  exception when others then
    null; -- An unreachable n8n must never stop the email being recorded.
  end;
  return new;
end;
$$;
revoke execute on function gym.forward_email() from public;

create trigger outbox_forward
  after insert on gym.outbox
  for each row execute function gym.forward_email();

select cron.schedule('gym-follow-ups', '* * * * *', $$select gym.send_due_follow_ups()$$);
