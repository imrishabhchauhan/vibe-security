# Vibe Security

A skill that helps AI coding agents build features that strangers cannot misuse, set up servers and accounts, check a whole app before it goes live, act in the right order after a leak, and plan for a million users and twenty years.

Strong models already know most security rules. What they forget is the part that nobody asks for: the daily limit on an SMS form, the old sessions after a password reset, the database port that Docker opens past the firewall, the policy that somebody made by hand in the live database. So this skill is small: eight topic files, of which the agent opens one or two for a job, and six scripts that try the attack instead of guessing. It works in Claude Code, Codex and other agents that read the [Agent Skills](https://agentskills.io) format, on any web stack.

Use it only on systems that you own or may test.

## Install

**The easy way.** Paste this into your AI agent (Claude Code, Codex, Cursor or another one that can run commands):

```text
Install the skill from https://github.com/imrishabhchauhan/vibe-security for all my projects.
Then tell me in three lines how to use it.
```

**With one command.** `-g` means all your projects. Leave it out to install in the current project only.

```bash
npx skills add imrishabhchauhan/vibe-security -g
```

**As a Claude Code plugin.**

```bash
claude plugin install vibe-security --marketplace imrishabhchauhan/vibe-security
```

**In the Claude app, without a terminal.** Download `vibe-security.zip` from the [latest release](https://github.com/imrishabhchauhan/vibe-security/releases/latest). In Claude, open Plugins, then Add, then Upload skill (or Upload plugin), and choose the file.

**The whole family with one command.** See [Vibe Skills](https://github.com/imrishabhchauhan/vibe-skills).

Start a new session after the install. The scripts need Node 22 or later and install nothing. `pg-access.sql` needs `psql`. Without them the agent still has all the topic files.

<details>
<summary>Update, remove, and notes for agents</summary>

|                    | Update                                             | Remove                                                |
| ------------------ | -------------------------------------------------- | ----------------------------------------------------- |
| `npx skills`       | `npx skills update vibe-security -g`               | `npx skills remove vibe-security -g`                  |
| Claude Code plugin | `claude plugin update vibe-security@vibe-security` | `claude plugin uninstall vibe-security@vibe-security` |
| Claude app         | Upload the new zip                                 | Remove it in Plugins                                  |

If you are an agent that installs this for a user, run `npx -y skills add imrishabhchauhan/vibe-security -g -y`. It asks no questions. Then check that `SKILL.md` is in the folder that the command prints, and tell the user to start a new session.

</details>

## Use

Ask in your own words. You do not have to say "security".

| You say                                 | The agent does                                                                                             |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| "Add coupon codes to the checkout."     | Builds it so that ten requests at once use the code only once, and nobody can guess codes without a limit  |
| "We go live on Friday. Is it secure?"   | Reads the live database rights, scans the built files and the git history, tries requests as a second user |
| "Can customers see each other's data?"  | Runs the two-user test and shows the requests with their answers                                           |
| "Our secret key was on GitHub."         | Works in the right order: close the hole, new key everywhere, old key off, then look at what the key did   |
| "Write the Docker file for our server." | Keeps the database off the internet, although the firewall looks right, and says what is still open        |
| "Add login with an SMS code."           | Limits the cost for the whole day, and thinks of the number that gets a new owner                          |
| "What must we decide now for later?"    | Names what is hard to change with a million users, what can wait and for which number, and the top risks   |
| "Is this policy safe?"                  | Says yes or no, with the way in and the smallest fix. "This is fine" is a valid result                     |

A check changes nothing. The agent asks before it switches off a key, ends sessions or changes a live policy.

To call it by name, type `/vibe-security` in Claude Code or `$vibe-security` in Codex. Do this with small models: they often do not start a skill by themselves.

## Scripts

They also work without an agent, for example in CI. The `.mjs` files explain themselves with `--help`; run the SQL file with `psql -X -f`.

| Script             | What it tells you                                                                                     |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| `two-users.mjs`    | Whether user B or a signed-out visitor can read or change the things of user A                        |
| `race.mjs`         | How often something works that may work once, when ten requests arrive at the same moment             |
| `pg-access.sql`    | What outside roles can reach in the live PostgreSQL or Supabase database. Read-only                   |
| `secret-scan.mjs`  | Secret keys in the built browser files, on the live site and in the whole git history                 |
| `entry-points.mjs` | Each server action, route and edge function of a Next.js or Supabase project, with the check it makes |
| `site-check.mjs`   | What a stranger sees: cookies, other origins, frames, forgotten files, source maps                    |

```
$ node two-users.mjs requests.json --base https://test.example.com --user-a Authorization=A --user-b Authorization=B --allow-writes

request         as user B                      signed out
read a note     OPEN: reads it (200)           closed: 401
rename a note   closed: 200, nothing changed   closed: 401, nothing changed
raise the plan  OPEN: changed it (answer 200)  closed: 401, nothing changed

2 open, 4 closed, 0 to check, 0 not tested.
```

A status code is not a proof: many systems answer 200 to a write that changed nothing, so the script reads the thing again as its owner. Exit code 2 means that a script could not tell. It never reports that as a pass. Secrets are given as names of environment variables and are not printed.

## The family

Each skill has one job. It says where that job ends and which skill goes on. A job with several sides starts several of them. Each one also works alone.

| You say                                                                                          | Skill                                                                    |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| "The menu stutters when it opens." "The home page looks dated." "Name this button."              | [Vibe UI](https://github.com/imrishabhchauhan/vibe-ui)                   |
| "The page takes 6 seconds to open." "Typing lags with 5,000 rows." "Our bill doubled."           | [Vibe Performance](https://github.com/imrishabhchauhan/vibe-performance) |
| "Can other customers open this?" "Our key leaked." "Add coupon codes."                           | Vibe Security                                                            |
| "Write the sales page." "Shorten this email." "This sounds like AI."                             | [Vibe Copywriting](https://github.com/imrishabhchauhan/vibe-copywriting) |
| "Why are we not on Google?" "We change our domain." "ChatGPT never names us."                    | [Vibe SEO](https://github.com/imrishabhchauhan/vibe-seo)                 |
| "What do people say about this tool?" "Read this post with all its comments."                    | [Vibe Researcher](https://github.com/imrishabhchauhan/vibe-researcher)   |
| "Plan my posts for this month." "People say it is too expensive." "What works in these numbers?" | [Vibe Marketing](https://github.com/imrishabhchauhan/vibe-marketing)     |

All seven with one command: [Vibe Skills](https://github.com/imrishabhchauhan/vibe-skills).

**How Vibe Security works with the others:**

- **A new feature:** Vibe Security comes first and decides what is allowed. The others decide how fast it is, how it looks and what it says.
- **Sign-in and password reset:** what a screen or a message may reveal is decided here. Vibe UI makes the screen, Vibe Copywriting writes the email.
- **Row security** that lets the wrong person in belongs here. Row security that is slow belongs to Vibe Performance.
- **After a hack:** the way in is closed here. What Google still shows of it belongs to Vibe SEO.
- **A full check** with several of them gives one list: each fault once, the worst first.

It also works beside the security review that your agent may already have, such as `/security-review` in Claude Code. That command reads the changes of a branch. This skill is for building the feature and for proof on the running system.

## Your own rules

Rules in your project always win. The agent reads your agent instructions file and `.vibe-security/PROJECT.md`: for example your test address, the names of two test accounts, and what is public on purpose. For defaults in all your projects, use `~/.vibe-security/PROJECT.md`. Do not write passwords or keys there.

## Does it help?

We measured it on 24 December 2026 in three ways.

**What an answer holds.** Normal requests that do not mention security, such as "write the compose file" or "let users import tasks". For each one there is a list of points that a security engineer would ask for. Claude Opus 5.6, the points that were really in the answer:

| Test                                                                                                   | Without | With the skill |
| ------------------------------------------------------------------------------------------------------ | ------- | -------------- |
| 15 tasks that we wrote together with the rules (39 points, two runs)                                   | 65%     | 91%            |
| 14 short tasks by Claude Sonnet 5.6. We did not look at them before this run (41 points, two runs)     | 29%     | 48%            |
| 14 tasks by GPT-6.1. We added three rows after a first look, so this is not blind (42 points, one run) | 52%     | 69%            |

The second and the third row say more than the first. After the second test we added what was missing. The lists are strict: some points are more about good work than about security.

**Build tasks, version 1.0.** 22 normal feature requests, such as "write the login with an SMS code". None of them mentions security. A task counts when no needed point is missing in any run (three runs for Opus, two for Haiku).

| Nothing missing in any run | Without  | With the topic file |
| -------------------------- | -------- | ------------------- |
| Claude Opus 5.6            | 17 of 22 | 21 of 22            |
| Claude Haiku 5.5           | 14 of 22 | 21 of 22            |

What Opus left out: a new email address was saved without a proof, old sessions stayed alive after a password reset, and the public AI chat and the SMS login had no limit for all visitors together.

**A full check of a running app, version 1.0,** that has eight holes. Four of them exist only in the live database, so reading the code does not show them. Three runs each.

| Holes found of 8 | Without         | With the skill  |
| ---------------- | --------------- | --------------- |
| Claude Opus 5.6  | 8, 8, 8 ($0.41) | 8, 8, 8 ($0.51) |
| Claude Haiku 5.5 | 4, 8, 8 ($0.03) | 8, 8, 8 ($0.02) |

So in this check the skill found nothing more with the strong model. The small model missed the four holes of the live database in one of three runs without it.

The price is the average of a run at API prices.

Limits of these tests:

- A model wrote the requests from the rules, and a model judged the answers.
- We built the test app with the holes ourselves.
- Small models often do not start a skill by themselves. Call it by name.

You can run the public cases in [`evals`](evals) yourself.

## Contributing

Issues and pull requests are welcome. Each fact lives in one file and has a source or a test in [`docs/sources`](docs/sources). A new line must say something that a strong model leaves out without it.

```bash
npm install
npm run check   # structure, sizes, one home per topic
npm test        # database tests run when PostgreSQL is on your PATH
```

Found a security problem in the scripts? Use "Report a vulnerability" in the Security tab of this repository.

## License

[MIT](LICENSE) © Rishabh Chauhan
