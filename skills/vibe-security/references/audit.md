---
name: audit
owns: [order of a full check, commands of a full check, coverage of a large project, rank of findings, form of the report, checks before a release]
open_when: "the user asks if the app is secure, wants a security check or review of a whole project, or goes live soon"
not_here: {how to judge a test result: prove, rules for one feature: build, rules for login and staff: accounts, state of the live database: database}
---
# Full check

## Decide
**How far may you go?** Reading needs no question. Requests to a running system do: ask once, together with everything else, for the test address, two accounts of two different customers, and read access to the live database catalog. Without them do the reading part, and put the untested part at the top of the report, not at the end.

**Order.** This file is enough to start; open others only when a step needs them. Steps 1 to 3 run at the same time. `S` is the `scripts` folder of this skill, and logins are given as names of environment variables.

1. **Live database:** `psql "$DATABASE_URL" -f S/pg-access.sql`. Compare the policies, grants, views and functions with the migrations. What is only in the live database was made by hand, and no code review can see it.
2. **Keys:** `node S/secret-scan.mjs dist --git` (built browser files and the whole history). No build? Make one with the production settings, or use `--url` on the live site.
3. **Doors:** `node S/entry-points.mjs .` or the route list, then the data API, webhooks, scheduled jobs, edge functions, buckets and admin tools. Write the list down and tick each one: in a large project the hole is in the file nobody opened. Read the code behind each with the four questions of `build`, and follow one login helper to its end.
4. **Second user:** put the requests that would hurt most in a file (form in `prove`), then
   `node S/two-users.mjs requests.json --base <test url> --user-a Authorization=A_TOKEN --user-b Authorization=B_TOKEN --all apikey=PUBLIC_KEY --allow-writes`. Send some straight to the data API, not only to the app.
5. **Ten at once** on money, credits, coupons and seats:
   `node S/race.mjs <url> --body body.json --header Authorization=A_TOKEN --check <url that shows the balance> --allow-writes`
6. **From outside:** `node S/site-check.mjs <public address>`, the server's own address without the CDN, old subdomains, false mail in the name of each domain (see `servers`), and versions with known holes (`npm audit` or the tool of the stack).
7. **Size and years:** build workflow, containers, backups and alarms with `servers`; who owns the domain and the main accounts, and what is hard to change later, with `grow`. Ask the owner what the code cannot show, all at once.

## Traps
- A clean read is not a clean system: files show the state somebody planned.
- A list of small things hides the big one. Headers, version numbers and other points without a way to use them go into one line at the end.
- Some fixes lock people out or stop a live part. List them separately and ask first.

## Defaults
**Rank by what a stranger gains, and what they need for it:**

| Level | Means |
|---|---|
| 1 | Without an account, or with a free one: data or money of others, more rights, code on the server. Stops the release |
| 2 | The same, but only with a role, a stolen link or luck in timing. Before the release, and first the ones that reach everybody's data |
| 3 | Makes another hole worse. After the release, with a date |

**One finding:**
```
### 1. Every signed-in user reads all notes (level 1, proven)
Try: GET /rest/v1/notes with the login of Bob gave 3 rows, 2 of them of Alice.
Cause: live policy "temp support access" on public.notes, using (true). It is in no migration.
Fix: drop the policy in a new migration. Nothing in the code uses it.
Check: the same request gives 1 row, and Alice still sees her 2.
```
Mark each one **proven** (you did it), **read** (from code or settings, with the line) or **open question** (what you need to know). Then the list of what was tested and closed, and the list of what was not tested and why. A person who decides about Friday needs both.

Report first and change nothing, unless the user asked for fixes. When they say yes: level 1 first, one fix at a time, the same request again after each.

## Prove
- For each door on the list there is a result: closed, open, or not tested with the reason. Fail: a door without a word.
- Take one hole that you found and one that you call closed, and let the other user try both again. Fail: another result than in the report.
