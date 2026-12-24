---
name: database
owns: [grants and row security, live state against migrations, policies, column rights, views and functions as open doors, storage buckets, realtime channels, tenant setting on pooled connections]
open_when: "the app uses Supabase or PostgreSQL with row security, a browser talks to the database API, or you add a table, view, function, policy, bucket or channel"
not_here: {test with two users: prove, sign-in and roles in a feature: build, changing leaked keys: leak}
---
# Database access

## Decide
**Ask the live database, not the migrations.** Tables, views and policies made in a dashboard or by an old script are in no file. Run `scripts/pg-access.sql` against each system: it needs a role that can read the catalog and it reads no rows. Then compare: an object that is live and in no migration is a finding by itself.

Two locks stand in front of each object, and both count. **Grants** say which role may touch it. **Row security** says which rows. No row security plus a grant is an open table. Row security without a policy is closed, which is right for tables that only the server uses.

| Object | What guards it |
|---|---|
| Table | Grant and policies. The policies do not limit columns |
| View | The rights of its owner, unless it has `security_invoker = true` (PostgreSQL 15 and later) |
| Materialized view, foreign table | The grant only |
| Function | `execute`, which everybody has by default. With `security definer` it runs with the rights of its owner, and these mostly skip the policies |
| Private bucket | Policies on `storage.objects`. A public bucket ignores them for reading |
| Realtime broadcast and presence | Policies on `realtime.messages`, for channels opened with `private: true` |

## Traps
- `revoke ... from anon, authenticated` does not close a function while PUBLIC still has `execute`. Revoke from `public` too. A default for one schema cannot take that right away: PostgreSQL gives it for the whole database.
- On Supabase, projects differ: many still give `anon` and `authenticated` rights on each new table and function in `public`. The platform is changing this default, for new objects only. So write grants, `enable row level security` and policies in the same migration, and do not trust the default of the project you know.
- Policies of the usual kind are joined with OR. One forgotten "temporary" policy with `true` opens the table again, however strict the others are. A limit that must hold for everybody, such as the second sign-in step, needs `as restrictive`.
- A person who may change their own row may change each column of it: plan, credits, role, verified. Revoke `update` on the table and grant it on the safe columns, or move those values to a table without a write policy.
- An insert policy on a members table that only compares the user ID lets anybody join any team as owner. Joining goes through an invitation on the server.
- Anonymous sign-ins have the role `authenticated`. "Signed in" is then no check at all; look at the `is_anonymous` claim, or at what the person bought.
- A secret key skips row security only while the request carries no user token. With one it runs as that user, so a test done with both proves nothing about the key.
- An address with a role that has BYPASSRLS, or with the owner role (without `force row level security`), skips every policy. Most ORM setups use one of them. Then only the WHERE in your code guards the rows.
- Behind a pooler in transaction mode, `SET app.tenant = ...` stays on the connection for the next customer. Use `set_config('app.tenant', ..., true)` inside the same transaction as the query.
- `auth.uid()` in a policy is null for signed-out visitors. `user_id is distinct from auth.uid()` and `not exists (...)` then become true. Name the role with `to authenticated`.

## Defaults
```sql
alter table public.notes enable row level security;
revoke all on public.notes from anon, authenticated;
grant select, insert, delete, update (title, body) on public.notes to authenticated;
create policy "own notes" on public.notes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke execute on function public.add_credits(uuid, int) from public, anon, authenticated;
grant execute on function public.add_credits(uuid, int) to service_role;
```
- A definer function that people may call takes the user from `auth.uid()`, not from a parameter, and has `set search_path = ''`. One that only policies use lives in a schema that the data API does not expose.
- Before you turn a view to `security_invoker`, check who reads it: people then see only the rows their own policies allow, and a list of colleagues may become empty.
- Fix a live object with a migration, so that the next copy of the system has the fix too.

## Prove
- `scripts/pg-access.sql` shows no OPEN line, and each CHECK line has a reason that somebody can say aloud. Fail: "I think the app does not use it."
- As user B, ask the data API for each exposed table, view and function by name, with the public key. Fail: a row of somebody else, or a function that shows or changes more than B may.
- As user A, try to set the plan, the credits and the role of the own row. Fail: the row changed.
