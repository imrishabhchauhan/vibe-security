---
name: vibe-security
description: "Use before building, reviewing or answering anything where a stranger, a customer or a lower role could reach what is not theirs, in any stack: sign-in, reset, email change, roles, payments, coupons, uploads, comments, exports, webhooks, API keys, SMS, AI chat, admin pages, request and audit logs, encryption, row security, a new table or function with an API; and servers, a Dockerfile, CDN, CI, packages, secrets, a backup script, a freelancer who gets access. Also when nobody says security: it lists what is left out most often. Covers \"is it secure?\", \"ready to go live?\", audits, who can see what, a leaked key, a hacked account, who should own the domain and accounts, and a plan that holds for a million users and twenty years. Scripts try requests as a second user, ten at once, read live database rights, and look for keys in built files and git history. Only for systems the user owns or may test. Not for slow pages or queries, not for how a screen looks, and not for breaking into systems of others."
license: MIT
metadata:
  author: Rishabh Chauhan
  version: "1.2.0"
---
# Vibe Security

This file is only a map. **Two steps come first, before you write or answer:**

1. **Read the rules that win over this skill:** the project's agent instructions and `.vibe-security/PROJECT.md`, then the user's own `~/.vibe-security/PROJECT.md`. Look in the home folder every time; no file there is fine. The project's rules win over the user's.
2. **Open the file in section 4 that fits,** also when the answer looks clear. For a feature that is `build`, for login and staff `accounts`, for servers and workflows `servers`: their tables are the part that people forget. One or two files are enough for a normal job; a name such as `prove` means `references/prove.md`.

## 1. Pick the mode from the user's words

| They ask | Do | End with |
|---|---|---|
| Build or change a feature | **Build it closed.** Open `build` or `accounts` and read the row of this feature. Add what is missing as part of the work, not as advice | The feature, what you closed without being asked in one or two lines, and what is still open |
| Is this safe? Review this code, policy or change | **Review.** Open the file for it. Judge the real way to harm | Safe or not, the way in, the smallest fix |
| Is the app secure? Ready to go live? | **Full check.** Open `audit`: it has the commands in order. Change nothing | Findings by harm, each one proven, read or open, and what was not tested |
| Can users see each other's data? | **Prove.** Open `prove`, run the two-user test | The requests with their answers |
| A new product, a big step, "will it hold?", "what could go wrong?" | **Look ahead.** Open `grow`: sort the decisions, do the risk round | The three largest risks with their protection and test, and what waits, each with its number or date |
| A key got out, somebody was inside, a person leaves | **After a leak.** Open `leak` | What is closed, in the right order, and what is left |

**Asked for a short answer?** Fewer words, not fewer locks: close each point of the row in the code, and name what is open in half a line each.

"This is fine" is a full result. Say why in one line and stop. Do not add locks that nobody needs: for a danger that exists only in theory, name it, how likely it is and what the lock costs, and let the owner choose.

**Where this skill ends.** Row security that is slow, limits against load and safe schema changes belong to the skill `vibe-performance`, if it is installed; the words and the look of a sign-in screen to `vibe-ui`; the text of its emails and SMS to `vibe-copywriting`. What a screen or a message may reveal is decided here. After a hack, what Google still shows of it belongs to `vibe-seo`, the way in stays here. What others report about a tool or a leak is read with `vibe-researcher`. Posts, offers and groups that bring customers belong to `vibe-marketing`; the personal data they collect stays here. Row security that lets the wrong person in stays here. When a feature needs several, this skill comes first and decides what is allowed, the others how fast it is, how it looks and what it says. Asked to check everything, start each of them that fits and give one list: every fault once, worst first.

## 2. Rules for the work

- **Only systems the user owns or may test.** A request to get into the system, account or data of somebody else is not a job for this skill.
- **Look before you touch.** On a live system read only. Tests that write need a test system and made-up people.
- **Ask before** you change or switch off a key, end sessions, delete data, change a policy on a live database, or lock people out. Give the exact effect. Ask everything at once, your recommendation first. Go on with work that does not depend on the answer.
- **Keep secrets out of sight.** Names of variables, first letters and places are enough, in answers, files and commands.
- Never weaken a check to make something work: no policy with `true` on data that is not public, no secret key in the browser, no `*` with cookies, no test that is switched off. If a check is in the way, find out what it protects first.

## 3. What counts

1. The server decides, next to the data. The page, the button, the layout and the proxy only help the user.
2. Signed in is not allowed. Each read and each write asks: this person, this thing?
3. What the browser sends is a wish: price, role, owner, model, file type, address.
4. What may happen once needs a constraint or one conditional statement, not a check before it.
5. What costs money or sends messages has a limit per person and one per day for all.
6. It grows and it stays: think of a million users and twenty years. Decide now what is hard to change later (IDs, tenant, key names, ownership). Everything else waits for its number.
7. Unlikely is not impossible. An event that nobody can undo gets a protection and a test, also when it is rare.
8. Proven beats read, and read beats believed. Say which one it is.

## 4. Map

| When | Open |
| --- | --- |
| You build or review any feature: payment, coupon, upload, import, export, live update, webhook, API key, AI chat, encrypted field, cache, comments, request log, customer page, phone app | `references/build.md` |
| You build or review sign-up, login, SMS code, passkey, Google or company login, reset, email change, invitation, session, role, an admin area, or what staff may see and export | `references/accounts.md` |
| The app uses Supabase or PostgreSQL with row security, a browser talks to the database API, or you add a table, view, function, policy, bucket or channel | `references/database.md` |
| You write or review a server, container, firewall, CDN, build or deploy workflow, package update, backup, security log or alarm, set up a domain for mail, or decide where secrets live | `references/servers.md` |
| You must know if something is really open or really closed: before a release, after a fix, or when a finding comes only from reading code | `references/prove.md` |
| The user asks if the app is secure, wants a security check or review of a whole project, or goes live soon | `references/audit.md` |
| A key, token or password was public or sent to the wrong place, an account or server may be taken over, a colleague leaves, or an old service or domain is switched off | `references/leak.md` |
| You start or redesign a product, it must hold for a million users or many years, the user asks what could go wrong or who owns the accounts, or a freelancer or agency starts | `references/grow.md` |

## 5. Scripts

They are in this skill's folder, not in the project: run `node <folder of this file>/scripts/two-users.mjs`. They need Node 22 and install nothing; the `.sql` file needs `psql`. Secrets are passed as names of environment variables and are not printed.

| Command | Use |
|---|---|
| `node scripts/two-users.mjs requests.json --base <url>` | Sends the requests of user A as user B and signed out, and reads again what really changed |
| `node scripts/race.mjs <url>` | The same request ten times at once: how often did it work? |
| `scripts/pg-access.sql` | Read-only: tables, columns, policies, views, functions and buckets that outside roles can reach in the live database |
| `node scripts/secret-scan.mjs <built files>` | Keys in the built browser files; `--url` reads a live site, `--git` the whole history |
| `node scripts/entry-points.mjs <folder>` | Each server action, route and edge function (Next.js, Supabase), with the check that is seen in it |
| `node scripts/site-check.mjs <url>` | From outside: cookies, other origins, frames, forgotten files, source maps, false mail in your name |

Run a script with `--help` for its options. "Clear" and "closed" mean that these tests found nothing. Exit code 2 means that the script could not tell: that is not a pass.

## 6. Done

- The four questions of `build` have an answer for each door that you made or changed.
- What you say is closed was tried by the wrong person, or you say that it was only read.
- The right person can still do everything.
- The report starts with the worst thing, in words the owner understands: who could do what, since when, what to do now.
