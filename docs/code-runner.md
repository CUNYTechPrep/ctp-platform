# The code runner

Runs a fellow's TypeScript or Python in their own browser. Nothing is sent to
the platform. The reasons are in [Homework code runs in the fellow's own browser, in a locked frame](adr/2026-12-22-run-homework-code-in-the-browser.md).

Try it at `/design-system/code-runner`, when the platform runs on your own computer. To check a browser, open
`/design-system/code-runner/checks` in it and press **Run the checks**. Both are for fellows, staff,
TAs and instructors. `pnpm check:runner` opens them without signing in, because it has no database.
`RUNNER_CHECKS` does that, and it only works on your own computer (`lib/auth/runner-checks.ts`).
The code box alone, without running anything, is in the design system (`/dev-help/design/homework#code-editor`).

## Using it

```tsx
<CodeRunner initialDrafts={{ typescript, python }} tests={tests} onChange={save} />
```

`components/homework/code-runner.tsx` is the code box, the buttons and the
results. `useRunner` (`lib/runner/use-runner.ts`) is the same thing without the
page around it. `tests` has the shape of a problem's `tests.json`
(`RunnerTests` in `lib/runner/protocol.ts`).

Real homework problems never go in this repo. `lib/runner/sample.ts` has a
made-up one.

## How a run works

```
page (components/homework)
  └─ locked frame  /runner/frame       lib/runner/frame/frame.ts, page.ts
       ├─ worker for TypeScript        worker-typescript.ts   a new one for each run
       └─ worker for Python            worker-python.ts       kept, with harness.py inside
```

1. The page sends the code to the frame. The frame starts a worker, or uses the
   Python one that is already loaded.
2. The worker says when the code starts, and the frame starts a 5-second clock.
   Each test gets its own 5 seconds.
3. Prints, errors and test results come back as plain text. The page never
   renders them as HTML.
4. If the clock runs out, the frame ends the worker. Python starts again right away.
5. A Python that is already loaded has 2 seconds to start a run. Code from the run
   before can still be busy in there, such as an async task that never ends. If so,
   the frame ends that Python and gives the run to a new one.
6. If the frame goes quiet too, the page replaces the frame. While a run waits to
   start, the page asks the frame every 3 seconds if it is still there, and gives
   the run to a new frame if it isn't.

A run is over when the code has finished and no timer it set is still waiting. In Python it's over when the code has finished. What it
left for later never runs.

## What the code can't reach

| It tries | What stops it |
| --- | --- |
| Cookies, storage, the page | The frame is sandboxed without `allow-same-origin`, so it has an origin of its own |
| Platform addresses, other sites | The frame's Content-Security-Policy only allows `/_next/static/runner/`, and workers inherit it |
| Looping after its run is over (Python) | The asyncio tasks and the timers it left are dropped when the run is over. If something still loops, the next run gets a new Python after 2 seconds |
| Looping or printing forever | The frame's clock, and the output limit in `lib/runner/output.ts` |
| Filling the memory | The frame's clock. If the browser ends the frame first, the page puts up a new one |

Safari runs the frame in the same process as the page. When code fills the memory
before the clock runs out, Safari sometimes closes the page and opens it again.
A fellow's saved draft is still there. The browser checks report it when it happens.
It also keeps some Python that loops busy for a while after it's stopped, and a new frame can take half a minute to open then.

This protects the platform from the code. It does not stop a person from faking a
result on their own computer, so passing tests are never saved or graded.

## The files

`scripts/runner-assets/plugin.ts` builds the three runner scripts and copies
Pyodide from `node_modules` into `/_next/static/runner/`. Browsers keep them for
a year: the runner's folder is named by a hash, and Pyodide's by its version.
They are sent with `Access-Control-Allow-Origin: *`, because the locked frame
counts as another site.

To move to a new Pyodide, change its version in `package.json`, install, and let
the browser checks pass.

## Checks

- `pnpm test`: limits, comparing, error lines, and `harness.py` in the real Pyodide.
- Story tests: the code box and the results, with a made-up runner.
- `.github/workflows/runner-browsers.yml`: the whole thing in real Chrome,
  Firefox and Safari on macOS. Its summary page has a table for each browser,
  with timings. To run it on your own Mac, turn on "Allow remote automation" in
  Safari and run `pnpm build:bundle && pnpm check:runner`.
