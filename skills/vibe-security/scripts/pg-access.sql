-- Who can reach what in this database. Read-only: it reads the catalog, no row of your tables. PostgreSQL 13 or later, run with psql:
--   psql -X -f pg-access.sql                              (Supabase: checks the roles anon and authenticated)
--   psql -X -v roles=app_user,reporting -f pg-access.sql  (other systems: the roles that act for a customer)
-- Give the connection in PGHOST, PGPORT, PGUSER, PGDATABASE, PGSSLMODE and PGPASSWORD (or a pgpass file). An address with
-- a password on the command line can be read in the process list. With nothing set, psql opens a local database, so check
-- the database name in the first table.
-- OPEN = this role can do it now. CHECK = read it and decide. A part without rows found nothing. This list shows open doors;
-- it cannot see a policy that is written wrong in a subtle way. Only a test with two users shows that: two-users.mjs.
\set QUIET on
\set ON_ERROR_STOP off
\pset pager off
\pset null '-'
\pset footer off
\if :{?roles} \else \set roles 'anon,authenticated' \endif
\set start 'BEGIN READ ONLY; SET LOCAL statement_timeout = ''15s''; SET LOCAL lock_timeout = ''2s'';'
\set stop 'COMMIT;'
\set outside 'outside AS (SELECT oid, rolname FROM pg_roles WHERE rolname = ANY (string_to_array(replace(:''roles'', '' '', ''''), '','')))'
\set ours 'n.nspname !~ ''^(pg_|information_schema$)'' AND NOT EXISTS (SELECT 1 FROM pg_depend x WHERE x.objid = c.oid AND x.classid = ''pg_class''::regclass AND x.deptype = ''e'')'
-- Schemas that Supabase itself owns and guards. Your own objects do not belong there.
\set platform 'n.nspname NOT IN (''auth'', ''storage'', ''realtime'', ''extensions'', ''graphql'', ''graphql_public'', ''vault'', ''net'', ''cron'', ''pgbouncer'', ''supabase_functions'', ''supabase_migrations'')'

:start
SELECT count(*) > 0 AS has_roles, coalesce(string_agg(rolname, ', ' ORDER BY rolname), '') AS found,
       to_regclass('storage.buckets') IS NOT NULL AS has_buckets, to_regclass('realtime.messages') IS NOT NULL AS has_realtime,
       current_setting('server_version_num')::int >= 150000 AS has_invoker
FROM pg_roles WHERE rolname = ANY (string_to_array(replace(:'roles', ' ', ''), ','))
\gset
SELECT current_database() AS database, current_setting('server_version') AS version, current_user AS connected_as, :'found' AS roles_checked;
:stop
\if :has_roles \else
\echo 'NOT TESTED: none of these roles exists here. Name the roles that act for a customer: psql -v roles=app_user -f pg-access.sql'
\endif

\echo
\echo '== 1. Tables these roles can reach that have NO row security: every row is open to them =='
:start
WITH :outside
SELECT 'OPEN' AS level, format('%I.%I', n.nspname, c.relname) AS "table", CASE c.relkind WHEN 'f' THEN 'foreign table' ELSE 'table' END AS kind,
       string_agg(o.rolname || ': ' || p.rights, '; ' ORDER BY o.rolname) AS rights
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace CROSS JOIN outside o
CROSS JOIN LATERAL (SELECT string_agg(lower(r), ', ') AS rights FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) AS r
                    WHERE has_table_privilege(o.oid, c.oid, r) OR (r <> 'DELETE' AND has_any_column_privilege(o.oid, c.oid, r))) p
WHERE c.relkind IN ('r', 'p', 'f') AND NOT c.relrowsecurity AND p.rights IS NOT NULL AND has_schema_privilege(o.oid, n.oid, 'USAGE') AND :ours AND :platform
GROUP BY n.nspname, c.relname, c.relkind ORDER BY 2;
:stop

\echo
\echo '== 2. Policies that let in more people than they seem to =='
:start
WITH :outside
SELECT CASE WHEN why LIKE 'user_metadata%' OR (why LIKE 'true%' AND p.cmd <> 'SELECT') THEN 'OPEN' ELSE 'CHECK' END AS level,
       format('%I.%I', p.schemaname, p.tablename) AS "table", p.policyname AS policy, lower(p.cmd) AS action, array_to_string(p.roles, ', ') AS roles, why
FROM pg_policies p
CROSS JOIN LATERAL (SELECT coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '') AS rule) t
CROSS JOIN LATERAL (VALUES
  (CASE WHEN t.rule ~ '(user_metadata|raw_user_meta_data)' THEN 'user_metadata: users can change it themselves' END),
  (CASE WHEN p.permissive = 'PERMISSIVE' AND 'true' IN (p.qual, p.with_check) THEN 'true: every row, for everybody with this role' END),
  (CASE WHEN p.permissive = 'PERMISSIVE' AND t.rule ~* '^\W*(select\s+)?auth\.(role\(\)[^a-z]*(as role)?\W*=\W*''authenticated''|uid\(\)[^a-z]*(as uid)?\W*is not null)[^a-z]*(text)?\W*$'
        THEN 'only asks if somebody is signed in, not who' END)) AS reasons (why)
WHERE why IS NOT NULL AND p.schemaname NOT IN ('auth', 'extensions', 'vault') AND (p.roles = '{public}' OR EXISTS (SELECT 1 FROM outside o WHERE o.rolname = ANY (p.roles)))
ORDER BY 1 DESC, 2, 3;
:stop

\echo
\echo '== 3. Columns about rights or money that these roles may write (row security does not guard columns) =='
:start
WITH :outside
SELECT 'CHECK' AS level, format('%I.%I', n.nspname, c.relname) AS "table", string_agg(DISTINCT a.attname, ', ') AS columns,
       string_agg(DISTINCT o.rolname || ' ' || lower(r.action), ', ') AS "may"
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = ''
CROSS JOIN outside o CROSS JOIN (VALUES ('INSERT', 'a'), ('UPDATE', 'w')) AS r (action, code)
CROSS JOIN LATERAL (SELECT NOT c.relrowsecurity OR EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polpermissive AND p.polcmd::text IN (r.code, '*')
                      AND (p.polroles = '{0}' OR o.oid = ANY (p.polroles))) AS reachable) w
WHERE c.relkind IN ('r', 'p') AND w.reachable AND has_column_privilege(o.oid, c.oid, a.attnum, r.action) AND has_schema_privilege(o.oid, n.oid, 'USAGE') AND :ours AND :platform
  AND a.attname ~* '(^|_)(roles?|is_?admin|admin|is_?staff|permissions?|plan|tier|credits?|balance|quota|price|amount|total|discount|paid|verified|approved|banned|owner(_?id)?|status|subscription)(_|$)'
GROUP BY n.nspname, c.relname ORDER BY 2;
:stop

\echo
\echo '== 4. Views these roles can read that use the rights of the view owner, so the row security behind them is skipped =='
:start
WITH :outside
SELECT CASE WHEN c.relkind = 'm' OR guarded.n > 0 THEN 'OPEN' ELSE 'CHECK' END AS level, format('%I.%I', n.nspname, c.relname) AS "view",
       CASE c.relkind WHEN 'm' THEN 'materialized view: it has no row security at all' ELSE 'security_invoker is not on' END AS why,
       guarded.names AS tables_with_row_security, string_agg(o.rolname, ', ' ORDER BY o.rolname) AS readable_by
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace CROSS JOIN outside o
CROSS JOIN LATERAL (SELECT count(*) AS n, string_agg(t.name, ', ') AS names FROM (
    SELECT DISTINCT b.oid::regclass::text AS name FROM pg_rewrite w JOIN pg_depend d ON d.objid = w.oid AND d.classid = 'pg_rewrite'::regclass AND d.refclassid = 'pg_class'::regclass
    JOIN pg_class b ON b.oid = d.refobjid AND b.oid <> c.oid WHERE w.ev_class = c.oid AND (b.relrowsecurity OR b.oid = to_regclass('auth.users'))) t) guarded
WHERE c.relkind IN ('v', 'm') AND has_any_column_privilege(o.oid, c.oid, 'SELECT') AND has_schema_privilege(o.oid, n.oid, 'USAGE') AND :ours AND :platform
  AND (c.relkind = 'm' OR NOT EXISTS (SELECT 1 FROM unnest(c.reloptions) AS x WHERE lower(x) IN ('security_invoker=true', 'security_invoker=on', 'security_invoker=1', 'security_invoker=yes')))
GROUP BY n.nspname, c.relname, c.relkind, guarded.n, guarded.names ORDER BY 1 DESC, 2;
:stop

\echo
\echo '== 5. Functions with the rights of their owner (SECURITY DEFINER) that these roles can call =='
:start
WITH :outside
SELECT 'CHECK' AS level, format('%I.%I(%s)', n.nspname, f.proname, pg_get_function_identity_arguments(f.oid)) AS "function",
       CASE WHEN f.prosrc ~* 'auth\.(uid|jwt|role)\(' OR f.prosrc ~* 'current_setting\s*\(' THEN 'yes' ELSE 'NO' END AS asks_who_calls,
       CASE WHEN EXISTS (SELECT 1 FROM unnest(f.proconfig) AS x WHERE x LIKE 'search_path=%') THEN 'yes' ELSE 'NO' END AS fixed_search_path,
       string_agg(o.rolname, ', ' ORDER BY o.rolname) AS callable_by
FROM pg_proc f JOIN pg_namespace n ON n.oid = f.pronamespace CROSS JOIN outside o
WHERE f.prosecdef AND f.prorettype NOT IN ('trigger'::regtype, 'event_trigger'::regtype) AND has_function_privilege(o.oid, f.oid, 'EXECUTE') AND has_schema_privilege(o.oid, n.oid, 'USAGE')
  AND n.nspname !~ '^(pg_|information_schema$)' AND :platform AND NOT EXISTS (SELECT 1 FROM pg_depend x WHERE x.objid = f.oid AND x.classid = 'pg_proc'::regclass AND x.deptype = 'e')
GROUP BY n.nspname, f.proname, f.oid, f.prosrc, f.proconfig ORDER BY 3, 2;
:stop

\echo
\echo '== 6. New objects: what these roles get by themselves on every table or function made later =='
:start
WITH :outside
SELECT 'CHECK' AS level, pg_get_userbyid(d.defaclrole) AS made_by, coalesce(n.nspname, '(every schema)') AS schema,
       CASE d.defaclobjtype WHEN 'r' THEN 'tables' WHEN 'f' THEN 'functions' WHEN 'S' THEN 'sequences' ELSE d.defaclobjtype::text END AS objects,
       string_agg(DISTINCT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END, ', ') AS given_to
FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace CROSS JOIN LATERAL aclexplode(d.defaclacl) a
WHERE d.defaclobjtype IN ('r', 'f') AND (a.grantee = 0 OR a.grantee IN (SELECT oid FROM outside)) AND (n.oid IS NULL OR :platform)
GROUP BY 2, 3, 4 ORDER BY 3, 4, 2;
:stop

\echo
\echo '== 7. Login roles that row security does not stop. If your server connects as one of them, only your WHERE guards the rows =='
:start
SELECT CASE WHEN r.rolname = current_user THEN 'CHECK' ELSE '-' END AS level, r.rolname AS role, r.rolsuper AS superuser, r.rolbypassrls AS bypassrls, count(c.oid) AS owns_tables_not_forced
FROM pg_roles r LEFT JOIN pg_class c ON c.relowner = r.oid AND c.relkind IN ('r', 'p') AND c.relrowsecurity AND NOT c.relforcerowsecurity
WHERE r.rolcanlogin GROUP BY r.rolname, r.rolsuper, r.rolbypassrls HAVING r.rolsuper OR r.rolbypassrls OR count(c.oid) > 0 ORDER BY 1 DESC, 2;
:stop

\if :has_buckets
\echo
\echo '== 8. Storage buckets: a public one gives every file to anybody with the address, whatever the policies say =='
:start
SELECT CASE WHEN public THEN 'CHECK' ELSE '-' END AS level, name AS bucket, public, coalesce(file_size_limit::text, 'no limit') AS size_limit,
       coalesce(array_to_string(allowed_mime_types, ', '), 'every type') AS types FROM storage.buckets ORDER BY public DESC, name;
:stop
\endif

\if :has_realtime
\echo
\echo '== 9. Realtime: policies for private channels. None = private channels are closed; public channels are open to every key holder =='
:start
SELECT policyname AS policy, lower(cmd) AS action, array_to_string(roles, ', ') AS roles, left(coalesce(qual, with_check), 120) AS rule
FROM pg_policies WHERE schemaname = 'realtime' AND tablename = 'messages' ORDER BY 1;
:stop
\endif
