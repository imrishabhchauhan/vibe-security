---
name: accounts
owns: [sign-up and login, sign-in with another service or a company login, phone number as login, change of email or password, invitations and automatic access, sessions, limits at the login, admin, support and staff access]
open_when: "you build or review sign-up, login, SMS code, passkey, Google or company login, reset, email change, invitation, session, role, an admin area, or what staff may see and export"
not_here: {other features: build, policies in the database: database, proof that it holds: prove, a login that was stolen: leak}
---
# Accounts and staff

## Decide
**A person is their own ID in your database.** Email address, phone number and the login of another service only lead to it, and each of them can end, change or go to somebody else. Every other table points to your ID.

**What is the weakest way in?** An account is as safe as its easiest door: the reset by SMS, the support desk, the old password login beside the new company login. Close or raise that one first.

## Traps
What gets left out most often:

| Feature | Left out |
|---|---|
| Phone number as login | **The number gets a new owner.** After a pause the network gives it to somebody else, in India after 90 days at the earliest, and the code then opens the old account. When an account was silent for longer than the pause, ask for a second proof (email, passkey, old device), or start an empty account and keep the old one closed |
| SMS code | Expensive numbers in countries without customers: allow the countries you serve, limit per number, per address and **per day in total**, with an alarm. Cancel the code after five wrong tries |
| Sign-in with Google, Microsoft, Apple | Found by email. At Microsoft the admin of any company can set that field. Use the pair of issuer and `sub`. An account with the same email may have been made by a stranger who waits for the real person: join the two only after the old login was proven |
| Company login (SAML, OIDC) | A message from customer A names a user of customer B. The connection decides the customer, and only its proven domains count. The old password login stays open beside it. People who left stay signed in: short sessions, or their removal is sent to you (SCIM) |
| Access for everybody at one email domain | The domain is proven by a DNS record, asked again every few months, because domains end and get a new owner. Free mail domains refused, lowest role, one switch to end it |
| Limit at the login | A strict limit per address locks out a school, an office or a mobile network, where hundreds or thousands of people share one address. A lock per account lets a stranger lock out anybody. Count per account, per account with address, and in total. Slow down and ask for more proof instead of locking |
| Stolen password lists | One try per account from thousands of addresses passes each limit above. An alarm on failed logins in total, and new passwords checked against known leaked ones |
| Profile and settings | A new **email address** takes effect at once. Whoever sits at an open laptop then owns the account. Ask for the password, send a link to the new address, tell the old one with a way to undo it, change it only after the click, and end each open reset or login link |
| Password reset or change | **Other sessions stay signed in.** End them all, and tell the user by email. The same answer for known and unknown addresses, a stored hash of the token, one use. The link is built from a fixed address of your own, not from the `Host` header. Opening it changes nothing, because mail scanners open links: the token is used up when the new password is saved. No outside scripts on that page, `Referrer-Policy: no-referrer` |
| Removed or blocked user | Access tokens go on working until they end, often an hour. For actions that matter, look at the session or the account in the database |
| Invitation | The role from the form is higher than the role of the person who invites. The link is accepted by another email address |
| Admin area | Built with the normal login. **Admins and staff need a second factor,** best a passkey or security key, asked again before a refund or a new admin. Losing it is no way around it: a second admin gives the new one, not an email. See, change and refund are separate rights, checked on the server for each action |
| Support signs in as a user | No log of who and when, no limit in time, staff can enter accounts with more rights than their own |
| Staff search and export | One staff login takes all customers. Hide sensitive fields until somebody opens them, log **reading and exporting** with the number of rows, a daily limit per person, an alarm for unusual amounts, a second person for the large ones |

## Defaults
- Long logins on phones: a short access token, and a refresh token per device that the server can end. It is new at each use, an old one that comes back ends the login (with some seconds of grace for two calls at once), and it lies in Keychain or Keystore.
- Tokens are signed with a key that has a name (`kid`), and the check accepts two keys at a time. Then changing the key is routine.
- Ending all sessions sends everybody to the login in the same minute, with one SMS each. Do it in waves, unless somebody uses the hole right now.
- Offer a passkey. Do not ask for a new password every few months, only after a sign of a leak.

## Prove
- Make an account with the email of a test person and a password. Then sign in as that person through the other service. Fail: both now use one account.
- Send a login message of customer A with an email of customer B. Fail: it opens B.
- Fail thirty logins for one account from one address, then sign in as the owner from another. Fail: the owner is locked out.
- Export a list as staff. Fail: no log line says who, when and how many rows.
