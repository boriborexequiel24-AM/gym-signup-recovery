-- Every function here is `security definer` with an empty search_path, and
-- revokes PUBLIC execute right after it is created (Postgres grants it by
-- default), then grants only what each caller needs.

create sequence gym.member_numbers start 10001;

-- ---------------------------------------------------------------------------
-- Shared secrets
-- ---------------------------------------------------------------------------

-- Server code without a visitor session proves who it is with a shared secret
-- from gym.settings: `worker_secret` for the payment webhook and the retry
-- worker, `membership_secret` for the fake membership system. Each secret only
-- unlocks the few functions that need it, never the tables themselves.
create function gym.require_secret(setting_name text, given text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  expected text;
begin
  select value into expected from gym.settings where name = setting_name;
  if expected is null or given is null or given <> expected then
    raise exception 'not_authorized';
  end if;
end;
$$;
revoke execute on function gym.require_secret(text, text) from public;

-- ---------------------------------------------------------------------------
-- Visitors
-- ---------------------------------------------------------------------------

-- "Open the demo": the visitor's live session, or a new one if their network
-- hasn't opened `daily_limit` sessions in the last 24 hours.
create function gym.open_sandbox(ip_hash text, daily_limit int)
returns gym.sandboxes
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  sandbox gym.sandboxes;
  max_per_day int := least(greatest(daily_limit, 0), 50);
begin
  if uid is null then
    raise exception 'not_signed_in';
  end if;

  select * into sandbox from gym.sandboxes where user_id = uid;
  if found then
    if sandbox.expires_at > now() then
      return sandbox;
    end if;
    raise exception 'sandbox_expired';
  end if;

  perform pg_advisory_xact_lock(hashtext('gym.sandbox_openings:' || open_sandbox.ip_hash));
  if (select count(*) from gym.sandbox_openings o
       where o.ip_hash = open_sandbox.ip_hash and o.opened_at > now() - interval '24 hours') >= max_per_day then
    raise exception 'sandbox_limit_reached';
  end if;

  insert into gym.sandboxes (user_id) values (uid)
  on conflict (user_id) do nothing
  returning * into sandbox;
  if not found then
    select * into sandbox from gym.sandboxes where user_id = uid;
    return sandbox;
  end if;

  insert into gym.sandbox_openings (ip_hash) values (open_sandbox.ip_hash);
  return sandbox;
end;
$$;
revoke execute on function gym.open_sandbox(text, int) from public;
grant execute on function gym.open_sandbox(text, int) to authenticated;

-- The demo's switch: take the visitor's fake membership system up, down or flaky.
create function gym.set_membership_mode(mode text)
returns gym.sandboxes
language plpgsql
security definer
set search_path = ''
as $$
declare
  sandbox gym.sandboxes;
begin
  if mode not in ('up', 'down', 'flaky') then
    raise exception 'invalid_mode';
  end if;
  update gym.sandboxes set membership_mode = mode
   where id = gym.current_sandbox_id()
  returning * into sandbox;
  if not found then
    raise exception 'no_sandbox';
  end if;
  return sandbox;
end;
$$;
revoke execute on function gym.set_membership_mode(text) from public;
grant execute on function gym.set_membership_mode(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------

-- Called by the payment webhook after it has checked the payment provider's
-- signature. Saves the signup BEFORE anything talks to the membership system.
-- The payment ID is unique, so a webhook delivered twice is recorded once.
create function gym.record_payment(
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
          format('Payment of $%s received (%s). Signup saved before contacting the membership system.',
                 to_char(p_amount_cents / 100.0, 'FM999990.00'), p_payment_id));

  return query select new_id, false;
end;
$$;
revoke execute on function gym.record_payment(text, uuid, text, text, text, text, integer) from public;
grant execute on function gym.record_payment(text, uuid, text, text, text, text, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Retry worker
-- ---------------------------------------------------------------------------

-- Takes one pending signup for an attempt right now (used straight after the
-- payment). The 60-second lease means two workers can never work on the same
-- signup at once. Returns nothing if it is done or someone else has it.
create function gym.claim_signup(secret text, p_signup_id uuid)
returns setof gym.signups
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform gym.require_secret('worker_secret', secret);
  return query
    update gym.signups
       set locked_until = now() + interval '60 seconds', attempts = attempts + 1
     where id = p_signup_id
       and status = 'pending'
       and (locked_until is null or locked_until < now())
    returning *;
end;
$$;
revoke execute on function gym.claim_signup(text, uuid) from public;
grant execute on function gym.claim_signup(text, uuid) to anon, authenticated;

-- Takes every pending signup whose next try is due, skipping any another
-- worker already holds.
create function gym.claim_due_signups(secret text, max_count int)
returns setof gym.signups
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform gym.require_secret('worker_secret', secret);
  return query
    with due as (
      select s.id
        from gym.signups s
        join gym.sandboxes b on b.id = s.sandbox_id and b.expires_at > now()
       where s.status = 'pending'
         and s.next_attempt_at <= now()
         and (s.locked_until is null or s.locked_until < now())
       order by s.next_attempt_at
       limit least(greatest(max_count, 1), 50)
       for update of s skip locked
    )
    update gym.signups s
       set locked_until = now() + interval '60 seconds', attempts = s.attempts + 1
      from due
     where s.id = due.id
    returning s.*;
end;
$$;
revoke execute on function gym.claim_due_signups(text, int) from public;
grant execute on function gym.claim_due_signups(text, int) to anon, authenticated;

-- Records how an attempt went. Outcomes:
--   created         the membership system created the member just now
--   found_existing  a check first found the member already there (an earlier
--                   attempt created it but its reply was lost), so we link it
--   unavailable     the membership system was down or refused the request
--   timeout         no reply in time: the member may or may not exist
-- Failures are retried after 1, 2, 4, then every 8 minutes, up to 8 attempts.
create function gym.finish_attempt(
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

    insert into gym.events (sandbox_id, signup_id, kind, detail)
    values (s.sandbox_id, s.id, 'access_sent',
            format('Access details sent to %s: member number %s and door code.', s.email, p_member_number));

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
  end if;
  return s;
end;
$$;
revoke execute on function gym.finish_attempt(text, uuid, text, text, text, text) from public;
grant execute on function gym.finish_attempt(text, uuid, text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- The fake membership system's storage
-- ---------------------------------------------------------------------------

create function gym.membership_mode(secret text, p_sandbox_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  mode text;
begin
  perform gym.require_secret('membership_secret', secret);
  select membership_mode into mode from gym.sandboxes where id = p_sandbox_id and expires_at > now();
  if mode is null then
    raise exception 'no_sandbox';
  end if;
  return mode;
end;
$$;
revoke execute on function gym.membership_mode(text, uuid) from public;
grant execute on function gym.membership_mode(text, uuid) to anon, authenticated;

create function gym.membership_find(secret text, p_sandbox_id uuid, p_external_ref text)
returns setof gym.membership_members
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform gym.require_secret('membership_secret', secret);
  return query
    select * from gym.membership_members
     where sandbox_id = p_sandbox_id and external_ref = p_external_ref
     order by created_at
     limit 1;
end;
$$;
revoke execute on function gym.membership_find(text, uuid, text) from public;
grant execute on function gym.membership_find(text, uuid, text) to anon, authenticated;

-- Like real membership software, this happily creates a second member if
-- asked twice. Preventing that is the caller's job.
create function gym.membership_create(
  secret text,
  p_sandbox_id uuid,
  p_external_ref text,
  p_name text,
  p_email text,
  p_plan text
)
returns gym.membership_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  member gym.membership_members;
begin
  perform gym.require_secret('membership_secret', secret);
  insert into gym.membership_members (sandbox_id, member_number, door_code, external_ref, name, email, plan)
  values (p_sandbox_id, 'WB' || nextval('gym.member_numbers'),
          lpad(floor(random() * 1000000)::int::text, 6, '0'),
          p_external_ref, p_name, lower(p_email), p_plan)
  returning * into member;
  return member;
end;
$$;
revoke execute on function gym.membership_create(text, uuid, text, text, text, text) from public;
grant execute on function gym.membership_create(text, uuid, text, text, text, text) to anon, authenticated;
