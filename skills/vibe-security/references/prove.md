---
name: prove
owns: [two-user test, test of parallel requests, scan for keys in built files and history, look from outside, what counts as proof, rules for testing on a real system]
open_when: "you must know if something is really open or really closed: before a release, after a fix, or when a finding comes only from reading code"
not_here: {order and form of a full check: audit, what the live database allows: database, a key that already got out: leak}
---
# Prove

Reading code says what should happen. It cannot see a policy that somebody made by hand in a dashboard, a key that an old build still carries, a rule in a proxy, or two requests at the same moment.

## Decide
**Which system?** Use a test system or a local copy with made-up people. On a live system only read, only with your own test accounts, and only after the owner agrees. Everything below with `--allow-writes` really changes data.

| Question | Test |
|---|---|
| Can one customer reach the things of another? | `scripts/two-users.mjs`: two accounts from two different customers, and signed out |
| Can one action count twice? | `scripts/race.mjs` with a fresh coupon, seat or payout |
| What does the live database allow? | `scripts/pg-access.sql`, then two-users against the data API |
| Did a key get out? | `scripts/secret-scan.mjs` on the built browser files, on the site address, and with `--git` |
| What does a stranger see? | `scripts/site-check.mjs` on the address people use, not on the server behind it |
| Which doors exist at all? | `scripts/entry-points.mjs` (Next.js and Supabase), or the route list of the framework |

## Traps
- **A status code is no proof.** With row security, a write to a row of somebody else answers 200 or 204 and changes nothing. The other way round, code can change the row first and answer 403 after it. Read the thing again as its owner.
- **A refusal needs a counter-test.** The same request must work for the owner. If it fails for everybody (wrong body, ended login, missing key), "user B was refused" says nothing.
- Two test users in the same team or with the same role hide the hole between customers. Take two teams, and add a low role inside team A.
- The app is not the only way in. A data API answers to anybody who has the public key and a login, so send the requests to it directly, also for tables, views and functions the app never uses.
- An empty list can mean "closed" or "no data". Make sure that the owner sees at least one row.
- A new coupon for each race. On the second run the same one is used up and the test looks clean. A server with one process can hide a race that several servers show.
- Test the version people get. The scan needs a production build with the production variables; a development build holds other values.
- Do not print keys, tokens or personal data in the report. The first letters and the place are enough.

## Defaults
Write the requests of user A for the kinds of things that would hurt most: read, change and delete one of each, plus list, search, export, file download and "invite". Add the actions of a higher role, sent with a lower one. Take the addresses from the browser's network list or from the tests of the project.

```
[{ "name": "read note",   "url": "/rest/v1/notes?id=eq.1", "own": "text only A's note holds" },
 { "name": "raise plan",  "method": "PATCH", "url": "/rest/v1/profiles?id=eq.A", "body": { "plan": "pro" }, "check": "/rest/v1/profiles?id=eq.A" }]
```
A server action has no address of its own to call by hand. Test the check it uses, or send its request from the network list again with the login of the other user.

Keep the requests file in the project. After the next change it is the cheapest test there is: exit code 1 stops the release.

**What to write down for one hole:** who asked (user B, signed out), the request, the answer or the changed row, and the line or the database object that allows it. "Probably" and "should" mean that it was not tried: say so.

## Prove
- Break it on purpose: remove one check on the test system, or add a policy that allows all, and run the test. Fail: it still says closed.
- After a fix, run the request that worked before. Fail: it works, or the owner is now locked out as well.
