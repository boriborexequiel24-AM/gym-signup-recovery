-- Local development only (loaded by `supabase db reset`). The live project gets
-- its own random secrets, set by hand, never these.
-- host.docker.internal is how the database container reaches `npm run dev` on
-- this computer.
insert into gym.settings (name, value) values
  ('app_url', 'http://host.docker.internal:3000'),
  ('worker_secret', 'local-worker-secret'),
  ('membership_secret', 'local-membership-secret'),
  ('stale_after_seconds', '180'),
  ('follow_up_after_seconds', '120')
on conflict (name) do update set value = excluded.value;
