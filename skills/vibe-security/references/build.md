---
name: build
owns: [what each feature needs besides its function, sign-in and password change, invitations, payments and coupons, uploads and exports, messages that cost money, AI features, support access, webhooks]
open_when: "you build or review sign-up, login, reset, email change, invitation, payment, coupon, upload, export, SMS or email sending, webhook, API key, admin tool or AI chat"
not_here: {policies and grants: database, proof that it holds: prove, order of a full check: audit}
---
# Build it closed

Nobody asks for these lines. A feature without them works in the demo and fails in the first week with strangers.

## Decide
For each new door ask four things, on the server, at the place where the data is read or written:
1. **Who** is it? A proven login, not a cookie that exists and not an ID from the request.
2. **May this person do this to this thing?** Ownership or role is part of the query (`where id = ... and org_id = ...`). A hidden button, a layout and a proxy are not checks.
3. **What do they decide that they must not?** Price, role, plan, owner, paid, model, receiver: the server sets them.
4. **What if they do it ten times at once, or a thousand times tonight?** A constraint in the database for the first, a limit for the second.

## Traps
What gets left out most often, by feature:

| Feature | Left out |
|---|---|
| Profile and settings | A new **email address** takes effect at once. Whoever sits at an open laptop then owns the account. Ask for the password, send a link to the new address, tell the old one, change it only after the click |
| Password reset or change | **Other sessions stay signed in.** End them all, and tell the user by email. The same answer for known and unknown addresses, a stored hash of the token, one use |
| Removed or blocked user | Access tokens go on working until they end, often an hour. For actions that matter, look at the session or the account in the database |
| Invitation | The role from the form is higher than the role of the person who invites. The link is accepted by another email address |
| Coupon, credit, last seat | Check first, write later: ten requests at once all pass. Claim it in one statement: `update ... set used_by = $1 where code = $2 and used_by is null returning ...`, then give the credit in the same transaction |
| Coupon or code entry | No limit on guessing, per account and per address |
| Payment | The success page unlocks the product. Only the signed webhook, or a question to the payment service from the server, may do it, for this order, this amount and this user |
| Webhook | A valid old message is sent again: keep the event ID, and refuse a signature that is older than a few minutes. Events come in the wrong order, and `created` counts only whole seconds: ask the service for the state of now |
| SMS code | Expensive numbers in countries without customers: allow the countries you serve, limit per number, per address and **per day in total**, with an alarm. Cancel the code after five wrong tries |
| AI chat for visitors | The browser sends the model or the system text. No limit per visitor, no longest message, **no spending limit per day** |
| AI with tools | The customer ID comes from the model. Take it from the session. Text in emails, contacts and documents can hold orders for the model, so sending, paying and deleting need a click by a person |
| AI answer as Markdown | A picture address in the answer carries chat data to another server without a click. Show pictures from your own addresses only |
| Export to CSV | Cells that begin with `=`, `+`, `-` or `@` run in a spreadsheet: put `'` in front |
| Upload | The type is a claim of the browser, and SVG holds script. Encode pictures again or send files from another domain, choose the name yourself, limit the size where the file arrives |
| Fetching an address for a user | A redirect or a name leads to an inside address. Check each hop after the name is resolved, limit size and time |
| Support signs in as a user | No log of who and when, no limit in time, staff can enter accounts with more rights than their own |
| Customer API keys | Stored readable. Keep a hash, show the key once, give it a prefix that people can recognize, one switch per key |
| Error reports | Login headers, cookies, tokens in addresses and form fields go to another company: remove them before sending |

## Defaults
- A page, a layout and a route are separate doors. The check lives in one function next to the data (`getInvoice(user, id)`) and each door calls it.
- Pass the browser the fields it shows, not the row. In React Server Components each prop of a client component is in the page source.
- A missing secret must stop the start. `Bearer ${process.env.CRON_SECRET}` accepts "Bearer undefined" when it is not set.
- Limits count by account and by address. Which header holds the real address depends on the proxy in front: some drop what the visitor sends, some add to it. Send a false `X-Forwarded-For` once and look at what the limiter counted.
- What you leave out on purpose goes in one line of the answer: "No limit on guessing codes yet: needs a store for the counter."

## Prove
- Run the feature as a stranger: signed out, as another customer, with a lower role, with one field more than the form has. Fail: any of them works.
- Send the last step alone (the success page, the "accept" address, the save) without the steps before it. Fail: it works.
- Ten times at once for each thing that may happen once. Fail: more than one success, or a balance that does not fit.
