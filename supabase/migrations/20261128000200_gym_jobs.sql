-- Background jobs that run inside the database, so recovery doesn't depend on
-- anything else being switched on:
--   every minute  wake the app's retry worker if any signup is due
--   every minute  raise a "still pending" alert for signups stuck too long
--   every hour    delete expired demo sessions
-- And one trigger: warnings and critical alerts are posted to n8n.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Settings these jobs read (all optional; a missing one turns its job off):
--   app_url                      e.g. https://gym-signup-recovery.vercel.app
--   worker_secret                must match WORKER_SECRET in the app
--   alert_webhook_url            the n8n webhook that posts alerts to Slack
--   stale_after_seconds          default 180 (3 minutes) for the demo
--   alert_webhook_min_interval   seconds between n8n posts, default 30

-- Wakes the retry worker with one HTTP call, only when there is work to do.
create function gym.kick_worker()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  app_url text := (select value from gym.settings where name = 'app_url');
  secret text := (select value from gym.settings where name = 'worker_secret');
begin
  if app_url is null or secret is null then
    return false;
  end if;
  if not exists (
    select 1 from gym.signups s
      join gym.sandboxes b on b.id = s.sandbox_id and b.expires_at > now()
     where s.status = 'pending'
       and s.next_attempt_at <= now()
       and (s.locked_until is null or s.locked_until < now())
  ) then
    return false;
  end if;
  perform net.http_post(
    url := rtrim(app_url, '/') || '/api/worker/retry',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret),
    timeout_milliseconds := 30000
  );
  return true;
end;
$$;
revoke execute on function gym.kick_worker() from public;

-- "You know straight away": a signup still pending after the threshold gets
-- one critical alert, even if the retry worker itself has stopped running.
create function gym.raise_stale_alerts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  threshold interval := make_interval(secs => coalesce(
    (select value::int from gym.settings where name = 'stale_after_seconds'), 180));
  raised integer;
begin
  with stale as (
    update gym.signups s
       set stale_alerted = true
      from gym.sandboxes b
     where b.id = s.sandbox_id and b.expires_at > now()
       and s.status = 'pending'
       and not s.stale_alerted
       and s.created_at < now() - threshold
    returning s.id, s.sandbox_id, s.name, s.attempts
  ), alerted as (
    insert into gym.alerts (sandbox_id, signup_id, level, kind, message)
    select sandbox_id, id, 'critical', 'still_pending',
           format('%s has paid but their membership is still pending after %s attempts. Retries continue automatically; check the membership system.',
                  name, attempts)
      from stale
    returning 1
  )
  select count(*) into raised from alerted;
  return raised;
end;
$$;
revoke execute on function gym.raise_stale_alerts() from public;

-- Posts warnings and critical alerts to n8n, which sends them to Slack. Never
-- blocks or fails the alert itself. Public demo visitors can trigger alerts,
-- so posts are spaced out to keep the channel readable.
create function gym.forward_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  url text := (select value from gym.settings where name = 'alert_webhook_url');
  min_gap interval := make_interval(secs => coalesce(
    (select value::int from gym.settings where name = 'alert_webhook_min_interval'), 30));
begin
  if url is null or new.level = 'info' then
    return new;
  end if;
  if exists (select 1 from gym.alerts a
              where a.id <> new.id and a.level <> 'info' and a.created_at > now() - min_gap) then
    return new;
  end if;
  begin
    perform net.http_post(
      url := url,
      body := jsonb_build_object(
        'source', 'wattlebrook-signup-demo',
        'level', new.level,
        'kind', new.kind,
        'message', new.message,
        'signup_id', new.signup_id,
        'created_at', new.created_at
      ),
      headers := jsonb_build_object('Content-Type', 'application/json'),
      timeout_milliseconds := 5000
    );
  exception when others then
    null; -- An unreachable n8n must never stop an alert being recorded.
  end;
  return new;
end;
$$;
revoke execute on function gym.forward_alert() from public;

create trigger alerts_forward
  after insert on gym.alerts
  for each row execute function gym.forward_alert();

-- Expired demo sessions, everything they own, and their anonymous users.
-- The Supabase project is shared, so only users tagged `gym-signup` at
-- sign-in, or owners of an expired session here, are ever deleted.
create function gym.clean_up_expired_sandboxes()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed integer;
begin
  with expired as (
    select user_id from gym.sandboxes where expires_at <= now()
  ), gone as (
    delete from auth.users u using expired e
     where u.id = e.user_id and u.is_anonymous
    returning 1
  )
  select count(*) into removed from gone;

  delete from gym.sandboxes where expires_at <= now();

  delete from auth.users u
   where u.is_anonymous
     and u.raw_user_meta_data ->> 'app' = 'gym-signup'
     and u.created_at < now() - interval '24 hours'
     and not exists (select 1 from gym.sandboxes s where s.user_id = u.id);

  delete from gym.sandbox_openings where opened_at < now() - interval '24 hours';
  return removed;
end;
$$;
revoke execute on function gym.clean_up_expired_sandboxes() from public;

select cron.schedule('gym-kick-worker', '* * * * *', $$select gym.kick_worker()$$);
select cron.schedule('gym-stale-alerts', '* * * * *', $$select gym.raise_stale_alerts()$$);
select cron.schedule('gym-clean-up', '17 * * * *', $$select gym.clean_up_expired_sandboxes()$$);
