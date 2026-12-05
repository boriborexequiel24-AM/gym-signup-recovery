-- A shared secret on the database's calls to n8n.
--
-- Alerts (to Slack) and email copies (to Gmail) are posted to n8n webhooks.
-- Until now those calls carried no secret, so anyone who learned a webhook
-- address could post to it. Both now send `X-Webhook-Secret`, read from the
-- `n8n_webhook_secret` setting, and the n8n workflows check it (an n8n
-- "Header Auth" credential with the same value). The email workflow also
-- sends only to its own fixed address, whatever the call says.
--
-- Unchanged otherwise: a missing URL turns forwarding off, posts are spaced
-- out, and an unreachable n8n never stops the alert or email being recorded.

create or replace function gym.forward_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  url text := (select value from gym.settings where name = 'alert_webhook_url');
  secret text := (select value from gym.settings where name = 'n8n_webhook_secret');
  min_gap interval := make_interval(secs => coalesce(
    (select value::int from gym.settings where name = 'alert_webhook_min_interval'), 30));
begin
  if url is null or secret is null or new.level = 'info' then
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
      headers := jsonb_build_object('Content-Type', 'application/json', 'X-Webhook-Secret', secret),
      timeout_milliseconds := 5000
    );
  exception when others then
    null; -- An unreachable n8n must never stop an alert being recorded.
  end;
  return new;
end;
$$;
revoke execute on function gym.forward_alert() from public, anon, authenticated;

create or replace function gym.forward_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  url text := (select value from gym.settings where name = 'email_webhook_url');
  real_to text := (select value from gym.settings where name = 'email_real_to');
  secret text := (select value from gym.settings where name = 'n8n_webhook_secret');
  min_gap interval := make_interval(secs => coalesce(
    (select value::int from gym.settings where name = 'email_webhook_min_interval'), 60));
begin
  if url is null or real_to is null or secret is null then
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
      headers := jsonb_build_object('Content-Type', 'application/json', 'X-Webhook-Secret', secret),
      timeout_milliseconds := 5000
    );
  exception when others then
    null; -- An unreachable n8n must never stop the email being recorded.
  end;
  return new;
end;
$$;
revoke execute on function gym.forward_email() from public, anon, authenticated;
