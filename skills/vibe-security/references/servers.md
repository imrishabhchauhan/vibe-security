---
name: servers
owns: [servers and containers, the way around the CDN, packages and updates, build pipeline, place and change of secrets, security logs and alarms, backups that nobody can delete, false mail in your name]
open_when: "you write or review a server, container, firewall, CDN, build or deploy workflow, package update, backup, security log or alarm, set up a domain for mail, or decide where secrets live"
not_here: {speed and size of servers: grow, a secret that already got out: leak, rights in the database: database}
---
# Servers, build and packages

## Decide
Ask for each key, laptop, package and pipeline: **if this one is stolen tonight, what does it reach?** Make that smaller first. A second lock on the front door helps less than a build server that cannot delete the backups.

## Traps
- **Docker goes around the firewall.** A published port (`"5432:5432"`) is open to the internet, also when `ufw` allows only 22, 80 and 443. Databases and caches get no `ports` at all. What a program on the same server needs gets `127.0.0.1:` in front.
- **"Only the addresses of our CDN" is half closed.** Other customers of the same CDN come from the same addresses. Prove that it is your own zone: a tunnel, or a client certificate of your own (not the shared one). Old DNS records still show the address of the server: change it after the move.
- **SSH needs no open door,** also when it takes only keys: a hole in the SSH program itself is enough. Reach it through a private network (Tailscale, WireGuard) or the session service of the cloud. Keep the old way open until the new login was tried.
- **A tag of a build action can move** to other code. Lock it: on GitHub with the lock file (`.github/workflows/actions.lock`, made by `gh actions-lock`), or with the full commit number: `uses: actions/checkout@<40 characters> # v6`. `git ls-remote https://github.com/actions/checkout refs/tags/v6` shows it. A workflow that you write has this from the start; when you cannot look it up, the first open point says so. Give the workflow `permissions` with read only, plus what it needs.
- **A private package token in an image** stays readable in its layers, also when it came as `ARG` or `.npmrc` in an earlier step. Use `RUN --mount=type=secret`, and name the base image with its digest.
- A workflow that runs code from strangers (a pull request from a fork) has no secrets and no right to write.
- **New package versions are the way in for stolen packages, old ones for known holes.** So two speeds. Normal: wait one day to one week (pnpm 11 waits a day by itself, npm has `min-release-age`), and install scripts run only from a list. A hole that is used and can be reached from outside: the same day. About one in four of the used holes was used on or before the day it was published (first half of 2026).
- An alarm for holes that goes to "the team" goes to nobody. Write one name, a second name, and the time limit.
- **Backups in the same account die together with the system.** One stolen login deletes both. A copy goes to another account, with a lock that no role can lift before its date, and with its own key. The login that writes backups cannot delete or overwrite. The alarm comes from a place that waits for the file, because a script that did not run reports nothing.
- **Strangers can write mail as your domain,** also to your customers with a false invoice, until a DMARC record says what to do with it. Lists for servers leave this out. Each domain you own needs the record:
  - Sends nothing: `v=spf1 -all` and `p=reject` today.
  - Sends mail: first each sender (mailbox, app, newsletter, support desk) signs with DKIM for your domain, because SPF alone breaks when mail is forwarded. Then `p=none` with a mailbox for the reports that somebody reads, `quarantine`, `reject`. The standard (RFC 9989) says at least a month for each of the first two, and no `reject` where staff write to mailing lists.
  - `sp=none` leaves each subdomain open. No record stops a similar name (`acme-billing.io`) or a stolen mailbox.
- A log that the app may change is no proof. The app may add lines and nothing else, and a copy leaves the system. Say how long it is kept and cut the table by month, so that old parts can go.
- Laptops and coding agents do not hold production secrets. An agent that reads web pages, tickets or packages can be told by them to send what it can read. A skill, MCP server or editor extension of a stranger is code with your rights: read it, and lock its version.

## Defaults
**Changing a secret without a stop.** Each check accepts two values for a time: add the new one, let the sender use it, see in the log that the old one is no longer used, take the old one away. This holds for signing keys, webhook secrets, API keys and database logins (two users). Do it once for practice before it is needed.

**Machines get no stored keys.** Build and servers take a role for some minutes (OIDC, instance role). What must be stored has one place, one name for each system, and one key per service.

**Alarms look at totals,** not at single events: sign-ups, failed logins, codes sent, refunds, exports, rows read by one login, cost of AI, new admins, changes at DNS. Each one has a normal value and a person who gets it at night.

**How long logs stay** depends on the country: ask what the law says. In India 180 days (CERT-In), and one year under the DPDP rules from May 2027.

## Prove
- From another network, try each port of the server, and ask its own address for the site without the CDN. Fail: an answer.
- With the login that production uses, try to delete a test file in the backup place, and a test line in the log. Fail: it is gone.
- Restore last night's backup in an empty place that has no keys for mail and payments, count users and orders, then delete the copy. Fail: nobody has done it this quarter.
- Ask DNS for `_dmarc.` in front of each domain you own, also the unused ones. Fail: no record, or `p=none` for more than three months.
- Change one signing key in the test system while requests run. Fail: one of them is refused.
