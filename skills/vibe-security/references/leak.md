---
name: leak
owns: [a key or password that got out, order of changing keys, ending sessions, signs that somebody was inside, switching off a service or domain]
open_when: "a key, token or password was public or sent to the wrong place, an account or server may be taken over, a colleague leaves, or an old service or domain is switched off"
not_here: {finding keys in files and history: prove, sessions after a password change: accounts, changing a key without a stop: servers}
---
# After a leak

## Decide
**Is it really a secret?** Keys made for the browser (`sb_publishable_`, `pk_live_`, a Supabase token with the role `anon`) are public by design. There the question is what they can reach (see database).

**Is somebody using it right now?** Look at the log of the key first. If yes, or if there is no log to tell, switch the key off at once and accept that parts of the app stop. If the log shows nothing strange, change it now, without an outage, in this order:
1. Close the hole it came through. Otherwise the new key gets out the same way.
2. Make the new key, put it in each place that uses the old one, and check each place.
3. Switch off the old key and see that it is refused.
4. Read what the old key did since the day it got out: new users, new keys, changed settings, exports, bills.

Deleting the file, the commit or the message is the last step, not the first. It does not make the key secret again.

## Traps
- A force push does not remove a commit. It stays readable by its number, in forks, in clones and in pull requests, also in a private repository.
- Supabase: making new `sb_secret_` keys leaves the old `anon` and `service_role` keys working. They end only when you deactivate them, and that switches off both, so browser and phone apps need the publishable key first. Then revoke the old JWT secret as well: the old keys are signed with it, and anything that still trusts it accepts them.
- Do not begin with changing the JWT secret. On the old system it ends each login and both keys at the same moment.
- A new password does not end open sessions, and a deleted user keeps a valid access token until it ends.
- One key in five places means five places to change under stress. One key per service lets you switch off one.
- Save the logs and a copy of the disk before you clean or build new. Afterwards nobody can say what was taken.
- When a server ran an attacker's code, changing one key is not enough. Each secret that server could read is known. Build a new server from clean sources, then change them all.
- **Switching off a site:** remove the DNS name first, then the bucket, app or host behind it. In the other order a stranger can take the free name at the provider and publish under your domain, with your cookies in reach.

## Defaults
**A colleague leaves:** end sessions at the identity service, then the personal keys and tokens (code host, cloud, database, payment, AI), shared passwords they knew, devices, and the address where recovery mails go. A list of who has what makes this ten minutes instead of a week.

**Tell the owner in this form:** what got out, since when, what it could reach, what the logs show and for which days there are no logs, what is done, what is left. Personal data of customers in reach can start a legal deadline that runs from the moment you noticed: 6 hours in India (CERT-In, for many kinds of incidents), 72 hours in the EU (personal data). Say so in the first answer and leave the decision to the owner.

Ask before you switch off, delete or change a key that something live uses. Give the exact effect: "The phone app of version 2.1 stops until people update."

## Prove
- Use the old key once more. Fail: it still answers.
- Scan again: built files, the live site, all of the git history. Fail: a second key you did not change.
- Ask each part of the system for one normal action with the new key. Fail: one part still used the old one.
