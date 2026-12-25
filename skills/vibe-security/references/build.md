---
name: build
owns: [what each feature needs besides its function, payments and coupons, uploads, imports and exports, live updates, webhooks in and out, AI features, encrypted fields, cached answers, customer pages, comments of users, request logs, phone apps, deleting an account]
open_when: "you build or review any feature: payment, coupon, upload, import, export, live update, webhook, API key, AI chat, encrypted field, cache, comments, request log, customer page, phone app"
not_here: {login and roles: accounts, policies and grants: database, proof that it holds: prove, order of a full check: audit}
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
| Coupon, credit, last seat | Check first, write later: ten requests at once all pass. Claim it in one statement: `update ... set used_by = $1 where code = $2 and used_by is null returning ...`, then give the credit in the same transaction |
| Coupon or code entry | No limit on guessing, per account and per address |
| Payment | The success page unlocks the product. Only the signed webhook, or a question to the payment service from the server, may do it, for this order, this amount and this user, and only when it says paid: a bank debit succeeds days later (`checkout.session.async_payment_succeeded`). Access follows the state at the payment service: it ends after a refund or a lost dispute, and after a cancellation or failed renewal when the paid time is over |
| Webhook | A valid old message is sent again: keep the event ID, and, when the sender signs a time, refuse one that is older than a few minutes. Events come in the wrong order, and `created` counts only whole seconds: ask the service for the state of now |
| Webhooks that you send | The customer enters an inside address (see "Fetching an address"). The signature has no time and only one secret: allow two for a while, so that it can be changed without a gap |
| AI chat for visitors | The browser sends the model or the system text. No limit per visitor, no longest message, **no spending limit per day** |
| AI with tools | The customer ID comes from the model. Take it from the session. Text in emails, contacts and documents can hold orders for the model, so sending, paying and deleting need a click by a person |
| AI answer as Markdown | A picture address in the answer carries chat data to another server without a click. Show pictures from your own addresses only |
| Export to CSV | Cells that begin with `=`, `+`, `-` or `@` run in a spreadsheet: put `'` in front and quote each cell. Excel can drop the `'` when somebody saves the file again: offer .xlsx to people who edit it |
| Import from a file | Owner, project and role in the file are wishes: the server sets or checks them. Limit rows and field length, not only the file size. The same file sent twice makes nothing double |
| Live updates, notifications | Access is asked only when the connection opens. End it when somebody loses access, and check again after a reconnect. Send only after the change is saved |
| Upload | The type is a claim of the browser, and SVG holds script. Encode pictures again or send files from another domain, choose the name yourself, limit the size where the file arrives |
| Fetching an address for a user | A redirect or a name leads to an inside address. Check each hop after the name is resolved, limit size and time |
| Encrypted field | The name of the key does not stand with the value (`k2:...`), so the key can never be changed. Bind the value to its row (additional data), or it can be copied to another one. To search, store a keyed hash (HMAC): a plain hash of a phone or ID number is guessed in minutes |
| Cached answer | The key has no user, company or role, or the CDN stores it: one person gets the page of another. Test it with two logged-in users at the same address |
| Pages or HTML of customers | On a subdomain of the app they can set cookies for the app and count as the same site. Use a second domain. Keep back names such as `admin`, `mail` and `login`, and do not give a name that was given up to the next customer |
| Phone app | No smallest version that the server still accepts, and no switch on the server for each feature. Both must be in the first release: later the old app cannot learn it. The app switcher shows the last screen: cover salary, health and bank data there |
| Delete my account | Files, search, mail tool, payment service and other copies stay. After a restore from backup the person is back: keep the list of deleted IDs and delete again |
| Customer API keys | Stored readable. Keep a hash, show the key once, give it a prefix that people can recognize, one switch per key |
| Comments, posts, Markdown of users | Pictures from other servers show each reader's address to a stranger: load them through your own server. Clean the finished HTML with a list of what is allowed, not the Markdown. Reading and writing both ask: may this person see this project? |
| Request logs, error reports | They keep login headers, cookies, tokens in addresses (`?token=`) and form fields, often at another company. Write a list of what is logged, not of what is hidden, the route instead of the full address, and an end date |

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
