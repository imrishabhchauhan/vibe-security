---
name: grow
owns: [risk round, decisions that are hard to change later, protection for each size, long life of a system, ownership of domain and main accounts, end of a provider, encryption that gets old]
open_when: "you start or redesign a product, it must hold for a million users or many years, the user asks what could go wrong or who owns the accounts, or a freelancer or agency starts"
not_here: {login at large size: accounts, backups and updates: servers, order of a check today: audit}
---
# Many people, many years

Plan for a million users and for twenty years, also when today there are fifty. That does not mean to build it all now. It means that nothing built today must be torn down for it.

## Decide
**Sort each decision first.**

| Hard to change later: decide now, for the large size | Easy to change later: write the number that starts it |
|---|---|
| An own ID for each person, not the email or phone number | Bot check, firewall rules, stricter limits |
| The customer (tenant) on each row, and in each file path, cache key and job | A second region, a second SMS provider |
| Encrypted values that carry the name of their key and method | An outside test each year, a night shift, a certificate for company customers |
| IDs in addresses that cannot be guessed or counted | |
| Which personal data you take at all, and in which country it lies | |
| Who owns the domain and the main accounts | |
| Phone apps that can be told: "this version is too old" | |

A plan or a first version says one line about each row on the left, the owner of the domain and accounts too. It ends with three lines: what waits and for which number; what will end outside (certificates, encryption, a provider, a law, people who leave); the date of the next risk round.

**The risk round.** Go through it for a new product, before each large step, and once a year. Half an hour is enough.
1. **List** what could happen until the next round, also what sounds unlikely. Ask "what would end this business?": the domain is lost, a provider closes the account, the person with all the logins is gone, a main package is taken over, a law comes, a million false sign-ups arrive tonight.
2. **Rank** by harm, by how hard it is to undo, then by chance. A rare event that nobody can undo (domain, backups, identity papers) comes before a frequent one that a restart repairs.
3. **Take the top three.** For each the smallest protection, and a test that can fail.
4. **Write one line for each of the rest:** why it waits, and the number or date that brings it back ("at 10,000 users", "first company customer", "1 March").
5. **Do the tests,** then the next stage. The list goes into the project.

A danger that exists only in theory gets a line in the list, not code. Say what would go wrong, how likely it is and what the extra code costs, and let the owner choose.

## Traps
- **The domain is the master key.** Whoever has it gets the mail, and with it each password reset. It belongs to the company, two people can enter, transfer is locked, it is paid years ahead, and an alarm from outside watches its end date. Its recovery address does not lie on this same domain. Strangers can also send mail in its name until a DMARC record forbids it (see `servers`). The same for the cloud root login, code host, DNS, app stores and SMS sender.
- **Certificates get shorter:** at most 200 days since March 2026, 100 days from 15 March 2027, 47 days from 15 March 2029. Renewal by hand is over. The alarm comes from outside, because the renewal fails in silence.
- **Encryption gets old.** NIST calls RSA and elliptic curves of every size deprecated after 2030 and disallowed after 2035. What somebody records today can be read later, so start with data that must stay secret for ten years or more. First the key exchange, `X25519MLKEM768`, on each hop, also between the CDN and your server. Signatures and certificates follow. AES-256 can stay; keys that are wrapped with RSA or elliptic curves are the weak part.
- **A provider ends, or closes your account by mistake.** For login, payment, SMS and AI: can you leave with your users (IDs and password hashes)? One place in the code talks to each of them.
- **People who help for a while** (freelancer, agency): the code, cloud, domain and stores are in accounts of the company from the first day, and they are invited with the smallest rights, without production data. In many countries the rights to the code stay with them until a signed contract hands them over. On the last day change the shared secrets too, not only their login.
- Old versions live for years: phone apps, API keys, links in old emails. Each has an end date, and the server refuses it after that. Close a hole on the server first, also for the old app, then ask people to update.
- What you do not store cannot be stolen. Each personal field has an end date. Deleting also reaches files, search, mail tools and other providers, and is done again after a restore.

## Defaults
| When | At the latest now |
|---|---|
| First real user | Two people can enter each main account, a backup outside production, one restore tried, somebody gets the errors |
| 10,000 users or the first company customer | Log and limits for staff, company login, list of who has which access, an address for people who find holes (`security.txt`) |
| 100,000 users | Bot check at sign-up and login, alarms on totals, practice: change a key, restore, end all sessions |
| 1,000,000 users | Somebody is awake at night, a second way to send login codes, an outside test each year, changes go to a small part of the users first |

The numbers are advice. A product with health data, children or money starts one row lower.

## Prove
- Let the second person renew the domain, enter the cloud root login and release the app, without the founder. Fail: a code goes to the founder's phone.
- Read an encrypted value that was written with the old key after the key was changed. Fail: an error, or nobody knows how to change it.
- Open the risk list. Fail: a line without a number or date, or a list older than a year.
