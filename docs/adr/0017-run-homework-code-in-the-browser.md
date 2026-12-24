# 0017. Homework code runs in the fellow's own browser, in a locked frame

- **Status:** Proposed
- **Date:** 2026-12-22

## Context

Fellows answer homework problems in TypeScript or Python on the homework page,
with a Run button and a Run tests button. Their code is code we did not write.
It can loop forever, print forever, or try to read things it should not.

Running it on Cloudflare (Dynamic Workers or containers) would cost about $20 to
$30 a semester by our estimate, and it would mean running other people's code on
the platform's account. JupyterLite and our gistbox runner were looked at too:
gistbox has no Python and its time limit starts over each time something prints.

## Decision

Code runs in the browser, and nothing is sent to the platform.

- **Python** is [Pyodide](https://pyodide.org) 314.0.8 (CPython built for the
  browser), served from our own static files.
- **TypeScript** has its types removed by [Sucrase](https://github.com/alangpierce/sucrase),
  which keeps every line where it was, after Babel's parser has checked the
  syntax and named the line of a typo. Types are not checked.
- The code runs in a **worker inside a locked frame**: `/runner/frame`, an iframe
  with `sandbox="allow-scripts"` and a Content-Security-Policy that only allows
  the runner's own files. The frame has no origin of its own, so it has none of
  the platform's cookies, storage or pages.
- The **frame keeps the clock**. It stops the worker 5 seconds after the code
  starts. Loading Python is not counted, and printing never restarts the clock.
  Output stops at 1,000 lines.
- The editor is **CodeMirror 6**.

The worker starts from a `blob:` address where the browser allows it, and from a
`data:` address otherwise. Chrome 159 can't start a module worker from `blob:`
inside a sandboxed frame. In Safari 27.2 a worker started from `data:` can't
import the fellow's code. The frame tries once and remembers.

Passing the tests in the browser is not proof of anything, because a person can
change what their own browser says. Passes are not saved or graded.

## Consequences

### Positive

- No server cost, and no fellow's code on our account.
- The page never freezes: the worst pause we measured was 128 ms.
- Run works on a slow connection once the files are cached.

### Negative

- Python's first load is a 6.3 MB download (13.5 MB unpacked), then about
  3 seconds to start. After a stopped run Python starts again, which takes 2 to
  4 seconds. The page starts it early to hide most of that.
- We follow Pyodide's releases ourselves. Its license is MPL 2.0: we use the
  files unchanged. If we ever change them, we share those changes.
- What a browser allows inside a locked frame can change, so
  `.github/workflows/runner-browsers.yml` checks real Chrome, Firefox and Safari
  whenever the runner changes.

### Neutral

- Python packages such as numpy are not available. Nothing in the homework needs them.
- `console.log` text looks a little different from the browser's own console.
