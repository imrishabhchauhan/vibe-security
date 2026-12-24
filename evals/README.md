# Evals

Small public cases for `claude plugin eval`. Each one runs with and without the skill and shows the difference.

```bash
claude plugin eval . --runs 3 --no-publish
```

They cost usage of your own account. A case belongs here when a strong model without the skill gets it wrong at least once, or when it shows that the skill stays out of work that is not its own.

## Last result

24 December 2026, Claude Opus 5.6, 3 runs each way. The score goes from 0 to 1.

| Case                      | Without | With |
| ------------------------- | ------- | ---- |
| reset-ends-other-sessions | 0.00    | 1.00 |
| email-change-needs-proof  | 0.67    | 1.00 |
| public-key-is-fine        | 1.00    | 1.00 |
| leaves-a-slow-list-alone  | 1.00    | 1.00 |

The cases with 1.00 on both sides check that the skill does no harm: it does not call a public key a leak, and it stays out of a speed question.

We tried two more cases, a public AI chat and a partner webhook. Here Opus did well without the skill in all three runs, so we did not keep them.
