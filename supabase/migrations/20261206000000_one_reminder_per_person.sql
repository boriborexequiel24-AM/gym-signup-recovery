-- One "finish joining" reminder per person, not per checkout.
--
-- Leaving the payment page and coming back starts a new checkout. Before this,
-- each checkout had its own timer, so someone who left, came back and paid
-- still got the first checkout's reminder, and someone who left twice got two
-- (the email promises "We won't send another").
--
-- The rule now: a checkout's reminder is skipped when the same person (same
-- demo session and email) has a newer checkout, has paid any checkout, or has
-- already been sent a reminder. The newest checkout carries the timer.

create or replace function gym.reminder_still_needed(c gym.checkouts)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from gym.checkouts o
     where o.sandbox_id = c.sandbox_id
       and o.email = c.email
       and o.id <> c.id
       and (o.created_at > c.created_at or o.status = 'paid' or o.follow_up_sent_at is not null)
  );
$$;
revoke execute on function gym.reminder_still_needed(gym.checkouts) from public, anon, authenticated;

create or replace function gym.send_due_follow_ups()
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
       and gym.reminder_still_needed(k)
    returning k.*
  loop
    perform gym.email_follow_up(c, 'reminder timer');
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;
revoke execute on function gym.send_due_follow_ups() from public, anon, authenticated;

create or replace function gym.expire_checkout(secret text, p_payment_ref text)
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
  if c.follow_up_sent_at is null and gym.reminder_still_needed(c) then
    update gym.checkouts set follow_up_sent_at = now() where id = c.id;
    perform gym.email_follow_up(c, 'Stripe''s expiry, the backup');
  end if;
  return true;
end;
$$;
revoke execute on function gym.expire_checkout(text, text) from public;
grant execute on function gym.expire_checkout(text, text) to anon, authenticated;
