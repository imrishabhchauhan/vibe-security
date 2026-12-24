import assert from 'node:assert/strict';
import path from 'node:path';
import { after, test } from 'node:test';
import { startPostgres } from './helpers/postgres.mjs';
import { scripts } from './helpers/run.mjs';

const pg = await startPostgres(),
  skip = pg.reason ?? false;
// In CI a missing database must fail: skipped tests would look like passed ones.
if (skip && process.env.CI) throw new Error(skip);
if (skip) console.log(`skipped: ${skip}`);
after(() => pg.stop?.());

// The parts of a Supabase database that the report looks at.
const PLATFORM = `
  CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA realtime;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('request.jwt.claims', true), '{}')::jsonb $$;
  CREATE TABLE storage.buckets (id text, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  CREATE TABLE realtime.messages (id int, topic text); ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
  GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated;`;

if (!skip) {
  pg.sql(
    'postgres',
    'CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE owner_login LOGIN; CREATE DATABASE open; CREATE DATABASE closed;',
  );
  pg.sql(
    'open',
    `${PLATFORM}
    CREATE TABLE logs (id int, text text); GRANT SELECT, INSERT ON logs TO anon;
    CREATE TABLE only_server (id int); -- no row security, and no rights for outside roles: fine
    CREATE TABLE profiles (id uuid PRIMARY KEY, name text, email text, role text, credits int, plan text);
    ALTER TABLE profiles ENABLE ROW LEVEL SECURITY; GRANT SELECT, UPDATE ON profiles TO authenticated;
    CREATE POLICY own_read ON profiles FOR SELECT TO authenticated USING ((SELECT auth.uid()) = id);
    CREATE POLICY own_update ON profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
    CREATE TABLE notes (id int, owner uuid, body text); ALTER TABLE notes ENABLE ROW LEVEL SECURITY; GRANT ALL ON notes TO anon, authenticated;
    CREATE POLICY anybody_writes ON notes FOR UPDATE USING (true);
    CREATE POLICY signed_in ON notes FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL);
    CREATE POLICY admins ON notes FOR DELETE TO authenticated USING ((auth.jwt() -> 'user_metadata' ->> 'role') = 'admin');
    CREATE POLICY server_only ON notes FOR INSERT TO owner_login WITH CHECK (true);
    CREATE VIEW all_profiles AS SELECT id, name, email FROM profiles; GRANT SELECT ON all_profiles TO anon;
    CREATE VIEW safe_profiles WITH (security_invoker = on) AS SELECT id, name FROM profiles; GRANT SELECT ON safe_profiles TO anon;
    CREATE VIEW people AS SELECT id, email FROM auth.users; GRANT SELECT ON people TO authenticated;
    CREATE MATERIALIZED VIEW totals AS SELECT count(*) FROM notes; GRANT SELECT ON totals TO anon;
    CREATE FUNCTION add_credits(uid uuid, n int) RETURNS void LANGUAGE sql SECURITY DEFINER AS $$ UPDATE public.profiles SET credits = credits + n WHERE id = uid $$;
    CREATE FUNCTION my_role() RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$ SELECT role FROM public.profiles WHERE id = auth.uid() $$;
    CREATE FUNCTION closed_one() RETURNS void LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$; REVOKE EXECUTE ON FUNCTION closed_one() FROM PUBLIC;
    CREATE FUNCTION on_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN RETURN new; END $$;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon;
    ALTER TABLE notes OWNER TO owner_login;
    INSERT INTO storage.buckets VALUES ('a', 'reports', true, NULL, NULL), ('b', 'avatars', false, 1000, '{image/png}');`,
  );
  pg.sql(
    'closed',
    `${PLATFORM}
    CREATE TABLE notes (id int, owner uuid, body text); ALTER TABLE notes ENABLE ROW LEVEL SECURITY; GRANT SELECT, UPDATE (body) ON notes TO authenticated;
    CREATE POLICY own ON notes TO authenticated USING (owner = (SELECT auth.uid()));
    CREATE TABLE hidden (id int, role text);`,
  );
}

/** Runs the report and returns the lines of each part. */
function report(db, args = []) {
  const r = pg.psql(db, [...args, '-f', path.join(scripts, 'pg-access.sql')]);
  assert.equal(r.stderr, '', 'the report runs without an error');
  const text = r.stdout.replaceAll('\r', ''),
    parts = {};
  for (const block of text.split(/^== /m).slice(1)) parts[Number.parseInt(block, 10)] = block.split('\n').slice(3).filter(Boolean);
  return { parts, text };
}
const has = (lines, ...words) =>
  assert.ok(
    lines.some((line) => words.every((word) => line.includes(word))),
    `${words} in\n${lines.join('\n')}`,
  );
const lacks = (lines, word) => assert.ok(!lines.some((line) => line.includes(word)), `${word} not in\n${lines.join('\n')}`);

test('open database: every planted door is in the report', { skip }, () => {
  const { parts } = report('open');
  has(parts[1], 'OPEN', 'public.logs', 'anon: select, insert');
  lacks(parts[1], 'only_server');
  lacks(parts[1], 'profiles');
  has(parts[2], 'OPEN', 'anybody_writes', 'update', 'true:');
  has(parts[2], 'OPEN', 'admins', 'user_metadata');
  has(parts[2], 'CHECK', 'signed_in', 'not who');
  lacks(parts[2], 'own_read');
  lacks(parts[2], 'own_update');
  lacks(parts[2], 'server_only');
  has(parts[3], 'public.profiles', 'credits, plan, role', 'authenticated update');
  has(parts[4], 'OPEN', 'public.all_profiles', 'profiles', 'anon');
  has(parts[4], 'OPEN', 'public.people', 'auth.users');
  has(parts[4], 'OPEN', 'public.totals', 'materialized');
  lacks(parts[4], 'safe_profiles');
  has(parts[5], 'add_credits', '| NO ', '| NO ', 'anon, authenticated');
  has(parts[5], 'my_role', '| yes ');
  lacks(parts[5], 'closed_one');
  lacks(parts[5], 'on_change');
  has(parts[6], 'tables', 'anon');
  has(parts[7], 'CHECK', 'tester', 't ');
  has(parts[7], 'owner_login', ' 1');
  has(parts[8], 'CHECK', 'reports', 'no limit', 'every type');
  assert.equal(parts[9].length, 0);
});

test('closed database: nothing is called open', { skip }, () => {
  const { parts, text } = report('closed');
  for (const n of [1, 2, 3, 4, 5, 6, 8, 9]) assert.deepEqual(parts[n], [], `part ${n}`);
  assert.doesNotMatch(text, /OPEN +\|/);
});

test('a report about roles that do not exist says so', { skip }, () => {
  assert.match(report('closed', ['-v', 'roles=nobody_here']).text, /NOT TESTED: none of these roles exists/);
  assert.doesNotMatch(report('closed').text, /NOT TESTED/);
});

test('the report proves right: anon really changes a row through the planted policy', { skip }, () => {
  const out = pg.sql(
    'open',
    "INSERT INTO notes VALUES (1, gen_random_uuid(), 'mine'); SET ROLE anon; UPDATE notes SET body = 'theirs'; RESET ROLE; SELECT body FROM notes;",
  );
  assert.equal(out, 'theirs');
});
