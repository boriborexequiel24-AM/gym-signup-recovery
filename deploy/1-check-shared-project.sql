-- Read only. Run this first, in the shared project's SQL Editor.
--
-- The demo needs anonymous sign-ins. An anonymous visitor gets the
-- `authenticated` role, so this lists everything outside `gym` and Supabase's
-- own system schemas (public, leads, ops, crm, storage and any others) that
-- `authenticated` can reach and `anon` cannot: exactly what anonymous
-- sign-ins open up to anyone.
-- Steps 2 to 4 should be empty. Step 1 says whether the gym schema exists yet.

with other_schemas as (
  select oid, nspname from pg_namespace
   where nspname not like 'pg\_%' and nspname not in (
     'gym', 'information_schema', 'auth', 'extensions', 'graphql', 'graphql_public',
     'realtime', '_realtime', 'vault', 'net', 'cron', 'pgbouncer', 'pgsodium',
     'pgsodium_masks', 'supabase_functions', 'supabase_migrations', '_analytics')
), checks as (
  select 1 as step, 'gym schema already exists' as finding,
         format('gym (%s tables)', (select count(*) from pg_tables where schemaname = 'gym')) as detail
    from pg_namespace where nspname = 'gym'

  union all
  select 2, 'table signed-in users can touch but anon cannot',
         format('%s.%s (row level security %s)', n.nspname, c.relname, case when c.relrowsecurity then 'on' else 'OFF' end)
    from pg_class c join other_schemas n on n.oid = c.relnamespace
   where c.relkind in ('r', 'v', 'm', 'p')
     and (has_table_privilege('authenticated', c.oid, 'select, insert, update, delete'))
     and not has_table_privilege('anon', c.oid, 'select, insert, update, delete')
     and (not c.relrowsecurity
          or exists (select 1 from pg_policies p
                      where p.schemaname = n.nspname and p.tablename = c.relname
                        and 'authenticated' = any (p.roles)))

  union all
  select 3, 'policy written for signed-in users',
         format('%s.%s: "%s" (%s)', schemaname, tablename, policyname, cmd)
    from pg_policies
   where schemaname in (select nspname from other_schemas) and 'authenticated' = any (roles)

  union all
  select 4, 'function signed-in users can run but anon cannot',
         format('%s.%s', n.nspname, p.proname)
    from pg_proc p join other_schemas n on n.oid = p.pronamespace
   where has_function_privilege('authenticated', p.oid, 'execute')
     and not has_function_privilege('anon', p.oid, 'execute')

  union all
  select 5, 'extension already installed (fine either way)', extname::text
    from pg_extension where extname in ('pg_cron', 'pg_net')
)
select * from checks order by step, detail;
