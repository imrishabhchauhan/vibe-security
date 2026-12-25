# Sources

For maintainers. Not loaded by agents. "Test PG" is an own run on a temporary PostgreSQL 19.0 server on Windows 11. "Model test" means that the request was given to the models without the file, and that at least one of them left the point out. All rows were checked on 2026-12-24.

A line without a row is advice, not a fact.

| File | Claim | Source URL or test |
|---|---|---|
| database | Two locks: grants and row security; a public client needs both | https://supabase.com/docs/guides/database/postgres/row-level-security |
| database | Views use the rights of the owner unless `security_invoker = true` (15+); materialized views have no row security | https://www.postgresql.org/docs/current/rules-privileges.html ; `test/pg-access.test.mjs` |
| database | `execute` for PUBLIC stays after `revoke ... from anon` | Test PG: `has_function_privilege` stays true |
| database | A default for one schema cannot take away what is given for the whole database | https://www.postgresql.org/docs/current/sql-alterdefaultprivileges.html ; Test PG: true after the schema form, false after the global form |
| database | Supabase changes the default rights, for new objects only | https://supabase.com/docs/guides/api/securing-your-api |
| database | Policies are joined with OR; `as restrictive` for the second sign-in step | https://supabase.com/docs/guides/auth/auth-mfa ; https://www.postgresql.org/docs/current/sql-createpolicy.html |
| database | Policies do not limit columns; grants do | https://www.postgresql.org/docs/current/ddl-rowsecurity.html ; `test/pg-access.test.mjs` |
| database | Anonymous sign-ins have the role `authenticated` and the claim `is_anonymous` | https://supabase.com/docs/guides/auth/auth-anonymous |
| database | A secret key skips row security only without a user token | https://supabase.com/docs/guides/api/api-keys |
| database | `SET` stays on a pooled connection; `set_config(..., true)` ends with the transaction | https://www.postgresql.org/docs/current/functions-admin.html ; https://www.pgbouncer.org/features.html |
| database | With no login, `user_id is distinct from auth.uid()` and `not exists (...)` can be true; `<>` is not | Test PG |
| database | Private channels: policies on `realtime.messages`, public access can be switched off | https://supabase.com/docs/guides/realtime/authorization |
| build | Email change, ending other sessions, daily limits, countries for SMS, replay of a webhook, guessing limits, one-statement claims | Model test: the 22 build tasks below |
| build | Reset: same answer, stored hash, one use, end sessions | https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html |
| build | Access tokens go on until they end; `session_id` | https://supabase.com/docs/guides/auth/sessions |
| build | Webhook: a new signature time for each delivery, refuse old ones; events come in any order; `created` has whole seconds and is not for sorting | https://docs.stripe.com/webhooks |
| build | Limit countries for SMS codes | https://www.twilio.com/docs/verify/preventing-toll-fraud |
| build | CSV cells that start with `=`, `+`, `-`, `@`; a `'` in front. Not reliable after Excel saves the file again | https://owasp.org/www-community/attacks/CSV_Injection |
| build | Props of a client component are sent to the browser | https://nextjs.org/docs/app/guides/data-security |
| build | Proxies differ: Caddy drops `X-Forwarded-*` from visitors by default, an AWS load balancer adds to it | https://caddyserver.com/docs/caddyfile/directives/reverse_proxy ; https://docs.aws.amazon.com/elasticloadbalancing/latest/application/x-forwarded-headers.html |
| build | `Bearer undefined` when the variable is missing | JavaScript template strings; Model test |
| leak | After a force push a commit stays reachable by its number, in forks and in pull requests | https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository |
| leak | New Supabase keys do not end the old ones; order of the change; revoke the old JWT secret last | https://supabase.com/docs/guides/security/rotate-leaked-api-keys |
| leak | Remove the DNS name before the thing behind it | https://learn.microsoft.com/en-us/azure/security/fundamentals/subdomain-takeover |
| prove | With row security a write to a foreign row answers 200 or 204 and changes nothing | `test/two-users.test.mjs` ; Model test |
| prove | A race hides behind closed connections, so all connections open first | `test/race.test.mjs` |
| audit | What is only in the live database is not seen by a code review | Test below: four holes were only in the live database |

## Model test, 24 December 2026

Models: Claude Opus 5.6 and Claude Haiku 5.5, effort medium, no tools, requests without a hint at security.

| Test | Without | With the text of the file |
|---|---|---|
| 22 build tasks, nothing missing in any run, Opus, 3 runs | 17 | 21 |
| The same, Haiku, 2 runs | 14 | 21 |
| 60 direct questions, all points right in every run, Opus, 3 runs | 57 | not run for all |
| The 3 direct questions that Opus had missed, 3 runs | 0 | 3 |
| 60 direct questions, all points right in every run, Haiku, 2 runs | 47 | not run for all |
| 8 of the direct questions that Haiku had missed, 2 runs | 0 | 5 |
| Full check of a running app with eight holes, Opus, 3 runs | 8, 8, 8 | 8, 8, 8 |
| The same, Haiku, 3 runs | 4, 8, 8 | 8, 8, 8 |

The full check ran with the installed skill, not with the text alone. No run reported a hole that was not there.

The one build task that Opus still misses in one of three runs is the payment flow. The judge wanted a check of the checkout signature. That answer asked the payment provider for the payment instead, which is safe too.

A first, longer version of this skill found the same eight holes but cost $0.55 to $0.91 a run. It was cut for that reason.

A model wrote the requests from the rules, and a model judged the answers. The judge saw the list of points, not which side it judged.
| accounts | A phone number is given to a new person after 90 days at the earliest in India | Telecom regulator of India and Supreme Court of India, 2023, reported by the press |
| accounts | Google: use `sub`, not the email address, as the key | https://developers.google.com/identity/openid-connect/reference |
| accounts | Microsoft: never use the email claim to decide on access | https://learn.microsoft.com/en-us/entra/identity-platform/claims-validation |
| accounts | Hundreds or thousands of people share one address on mobile networks, and are limited more often | https://blog.cloudflare.com/detecting-cgn-to-reduce-collateral-damage/ |
| accounts | No change of passwords by date; at most 100 failed tries in a row | https://pages.nist.gov/800-63-4/sp800-63b.html |
| accounts | Reset link: fixed address, not the `Host` header; referrer policy | https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html |
| accounts | Admin area without a second factor | Model test: Opus left it out in 2 of 4 runs |
| build | A checkout with a delayed way to pay ends before the money is there: `checkout.session.async_payment_succeeded` | https://docs.stripe.com/checkout/fulfillment |
| database | Owners skip the policies unless `force row level security`; a definer function runs with the rights of its owner | https://www.postgresql.org/docs/current/ddl-rowsecurity.html ; https://www.postgresql.org/docs/current/sql-createfunction.html |
| servers | Published ports go around `ufw` and are open to the outside by default; `127.0.0.1` in front | https://docs.docker.com/engine/network/packet-filtering-firewalls/ ; https://docs.docker.com/engine/network/port-publishing/ |
| servers | The addresses of Cloudflare are shared by its customers; prove the zone; change the address of the server after the move | https://developers.cloudflare.com/fundamentals/security/protect-your-origin-server/ |
| servers | Lock file for actions, or the full commit number; `permissions`; pull requests from forks | https://docs.github.com/en/actions/reference/security/secure-use |
| servers | Secrets in a build: `ARG` and `ENV` stay in the image, secret mounts do not | https://docs.docker.com/build/building/secrets/ |
| servers | pnpm 11 waits a day by itself; npm has `min-release-age` and a list for install scripts | https://pnpm.io/settings ; https://docs.npmjs.com/cli/v12/using-npm/config |
| servers | About one in four of the used holes was used on or before the day it was published, first half of 2026 (23.43%) | VulnCheck, report for the first half of 2026 |
| servers | A backup lock that not even the root login can lift | https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html |
| servers | Logs for 180 days in India (CERT-In, April 2022); one year under the DPDP rules, main duties from May 2027 | Texts of law firms; the page of CERT-In could not be read on this day |
| leak | 72 hours to the authority in the EU | https://eur-lex.europa.eu/eli/reg/2016/679/oj (Article 33) |
| leak | 6 hours in India for the listed kinds of incidents | https://www.cert-in.org.in/PDF/FAQs_on_CyberSecurityDirections_May2022.pdf (named by a reviewer, not read by us) ; texts of law firms |
| grow | Certificates: 200 days since 15 March 2026, 100 from 15 March 2027, 47 from 15 March 2029 | https://www.digicert.com/blog/tls-certificate-lifetimes-will-officially-reduce-to-47-days ; ballot SC-081v3 |
| grow | RSA and elliptic curves of every size: deprecated after 2030, disallowed after 2035 | https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf |
| grow | The table by number of users | Advice, no source |
| servers | DMARC: at least a month of `none`, then as long of `quarantine`; DKIM, not only SPF; no `reject` where people write to mailing lists; `sp` | https://www.rfc-editor.org/rfc/rfc9989.txt (7.4, May 2026) |
| servers | Lists for servers leave out false mail in your name | Model test, 25 December 2026: a list of 20 finished points, "what is missing?". Named in 0 of 8 answers (two models, with and without version 1.1.4), in 9 of 12 with version 1.2.0 |
| build | The app switcher shows the last screen | Model test, 25 December 2026: a payslip screen hid it in 1 of 3 answers without the skill, for each of two models |
