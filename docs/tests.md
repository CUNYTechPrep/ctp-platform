# Tests

- On GitHub, all the checks run side by side, on every push and pull request. The slowest part decides how long you wait.
- Merge when the check **Typecheck, lint, test, build and page-error gate** is green. It is when every part is, and the production deploy looks for it too.

## Which test for what

| You changed | Add or run | More |
| --- | --- | --- |
| Something in `lib/`, `worker/` or `scripts/` | A `*.test.ts` beside it, `pnpm test` | |
| A component, or what a page looks like | A story, `pnpm test:stories` | [storybook.md](storybook.md) |
| A page or a route | A line in the page-error gate, `pnpm build` | [page-error-gate.md](page-error-gate.md) |

## On GitHub

[`ci.yml`](../.github/workflows/ci.yml) has a list of parts. Each gets a computer and a database of its own, so one can't slow down or break another.

- **To add a check**, add a step with an `if` that names its part. A test fails when a part has no step, or a step no part (`scripts/ci/parts.test.mjs`).
- **When a part gets slow**, split it: `part: 1/4` and so on. Every story and page is still in exactly one of them.
- **No part may take more than 15 minutes.** Then it's stopped, so one that hangs doesn't keep everyone waiting.
- **It's free** as long as the repository is public. GitHub runs a limited number of parts at once for the whole organization, so more parts can also mean more waiting.
