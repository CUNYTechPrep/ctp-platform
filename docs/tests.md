# Tests

- `pnpm smoke` answers one question in under two minutes: does the platform start, and do the pages a class needs work?
- On GitHub, all the checks run side by side, on every pull request and then on `main`. The slowest part decides how long you wait.
- Merge when the check **Typecheck, lint, test, build and page-error gate** is green. It is when every part is, and the production deploy looks for it too.

## Which test for what

| You changed | Add or run | More |
| --- | --- | --- |
| Something in `lib/` or `worker/` | A `*.test.ts` beside it, `pnpm test` | |
| Something in `scripts/` | A `*.test.mjs` beside it, `pnpm test` | |
| A component, or what a page looks like | A story, `pnpm test:stories` | [storybook.md](storybook.md) |
| A page or a route | A line in the page-error gate, `pnpm build` | [page-error-gate.md](page-error-gate.md) |
| Anything, and you want to know quickly if you broke something big | `pnpm smoke` | below |

## Smoke tests

```bash
pnpm build:bundle    # when the code changed
pnpm smoke
```

They need what [the page-error gate needs](page-error-gate.md#running-it-locally): Postgres with the seed, and Chromium.

About 20 pages open in a real browser, each as someone who needs it. The list is in [`scripts/smoke/checks.mjs`](../scripts/smoke/checks.mjs):

| Who | What has to work |
| --- | --- |
| Signed out | The sign-in page and a public profile. Homework sends them to the sign-in |
| Fellow | Their dashboard, homework, team and the syllabus |
| Fellow, doing homework | Write code, run the tests, save, come back to it, turn it in |
| TA | Who turned in what, the work that was just turned in, attendance |
| Instructor | The syllabus on the screen in class, who's next, the teams this week |
| Staff | Finding a person, inviting people, publishing homework |
| EPL partner | Their dashboard. For them, homework isn't there |

- **A page passes** when its own heading is there and nothing went wrong in the browser. The rules for that are the page-error gate's.
- **The homework one changes something.** It uses a made-up fellow who hasn't started on that problem, and takes the work out again.
- **When one fails**, `page-gate-report/smoke/` has a picture of the page and the Worker's log. On GitHub it's under the run's artifacts.

### Add one

Only for something that would stop a class, or keep people out. Everything else goes in the page-error gate, which opens every page anyway. Keep
the whole list under a minute, or people stop running it.

1. Add a line to `CHECKS`: who, which page, and what they should see on it.
2. Break the page on purpose, and look if the test fails. Then put it back.

## On GitHub

[`ci.yml`](../.github/workflows/ci.yml) has a list of parts. Each gets a computer and a database of its own, so one can't slow down or break another.

- **A branch without a pull request has no checks.** Open a draft to get them.
- **Neither does a pull request with a conflict.** They start when it's fixed.
- **A pull request that gets another base keeps its old green check**, and that one was for the old base. Merge `main` into it, and wait for the new check before you merge.
- **To add a check**, add a step with an `if` that names its part. A test fails when a part has no step, or a step no part (`scripts/ci/parts.test.mjs`).
- **When the stories or the page-error gate get slow**, split them further: `part: 1/4` and so on. Each check is still in exactly one part. The others can't be split like that, so give a slow step there a part of its own.
- **No part may take more than 15 minutes.** Then it's stopped, so one that hangs doesn't keep everyone waiting.
- **It's free** as long as the repository is public. GitHub runs a limited number of parts at once for the whole organization, so more parts can also mean more waiting.
