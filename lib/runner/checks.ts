// The runner's own checks, run in a real browser by /design-system/code-runner/checks.
// Unit tests can't cover these: they are about what a browser lets code in the
// locked frame do. CI runs the page in Chrome, Firefox and Safari
// (.github/workflows/runner-browsers.yml), and anyone can open it on their own computer.

import { createRunner, type RunInput, type Runner } from "./client";
import { MAX_OUTPUT_LINES, RUN_LIMIT_MS, RUNNER_LANGUAGES, RUNNER_LANGUAGE_LABELS, START_LIMIT_MS, type RunEnd, type RunnerLanguage, type TestResult } from "./protocol";
import { SAMPLE_FINISHED, SAMPLE_STARTER, SAMPLE_TESTS } from "./sample";

export type CheckResult = { name: string; ok: boolean; detail: string };
export type Timing = { name: string; ms: number };
export type CheckReport = { browser: string; results: CheckResult[]; timings: Timing[] };

type Finished = { end: RunEnd; output: string; lines: number; limited: boolean; tests: TestResult[]; startedAt: number; endedAt: number; ms: number };

async function runOnce(runner: Runner, input: RunInput): Promise<Finished> {
  const from = performance.now();
  let startedAt = from;
  const seen = { output: "", limited: false, tests: [] as TestResult[] };
  const { ended } = runner.run(input, (event) => {
    if (event.type === "started") startedAt = performance.now();
    else if (event.type === "output") seen.output += event.text;
    else if (event.type === "output-limit") seen.limited = true;
    else if (event.type === "test-finished") seen.tests[event.index] = event.result;
  });
  const end = await ended;
  const endedAt = performance.now();
  return { ...seen, end, lines: seen.output.split("\n").length - 1, startedAt, endedAt, ms: endedAt - from };
}

/** Longest time the page could not answer while something else was going on. */
async function whileWatchingThePage<T>(work: Promise<T>): Promise<{ value: T; longestPause: number }> {
  let last = performance.now();
  let longestPause = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    longestPause = Math.max(longestPause, now - last);
    last = now;
  }, 20);
  const value = await work;
  // The work may have ended by blocking the page, before the timer could see it.
  longestPause = Math.max(longestPause, performance.now() - last);
  clearInterval(timer);
  return { value, longestPause: Math.round(longestPause) };
}

const ENDLESS_LOOP = { typescript: `console.log("before");\nwhile (true) {}\n`, python: `print("before")\nwhile True:\n    pass\n` };
const ENDLESS_PRINT = {
  typescript: `let i = 0;\nwhile (true) console.log("line", i++);\n`,
  python: `i = 0\nwhile True:\n    print("line", i)\n    i += 1\n`,
};
const TYPO = {
  typescript: `const total = 1;\nconst list = [1, 2;\nconsole.log(total);\n`,
  python: `total = 1\nif total == 1\n    print(total)\n`,
};
const CRASH = {
  typescript: `type Item = {\n  price: number;\n};\nconst items: Item[] = [];\nconsole.log(items[0].price);\n`,
  python: `def price(items):\n    return items[0]["price"]\n\n\nprint(price([]))\n`,
};
const CRASH_LINE = { typescript: 5, python: 2 };
const ENDLESS_RECURSION = {
  typescript: `function again(n: number): number {\n  return again(n + 1) + 1;\n}\nagain(0);\n`,
  python: `def again(n):\n    return again(n + 1) + 1\n\n\nagain(0)\n`,
};
const DEEP_RECURSION = {
  typescript: `const depth = (n: number): number => (n === 0 ? 0 : 1 + depth(n - 1));\nconsole.log(depth(500));\n`,
  python: `def depth(n):\n    return 0 if n == 0 else 1 + depth(n - 1)\n\n\nprint(depth(500))\n`,
};
/** Each of these is over at once, and would then loop forever. The runner drops what's left, so it never starts. */
const LEFT_RUNNING = {
  "an async task": `import asyncio\n\nasync def later():\n    while True:\n        pass\n\nasyncio.ensure_future(later())\n`,
  // It waits in a loop, because time.sleep() would let the next run in.
  "a task that prints": `import asyncio, time\n\nasync def later():\n    while True:\n        end = time.monotonic() + 0.4\n        while time.monotonic() < end:\n            pass\n        print("from the last run")\n\nasyncio.ensure_future(later())\n`,
  "a browser timer": `import js\nfrom pyodide.ffi import create_once_callable\n\ndef later():\n    while True:\n        pass\n\njs.setTimeout(create_once_callable(later), 50)\n`,
};
/** This one starts before the runner can drop it, so the next run needs a new Python. */
const STILL_RUNNING = `import js\nfrom pyodide.ffi import create_once_callable\n\ndef later(_):\n    while True:\n        pass\n\njs.Promise.resolve().then(create_once_callable(later))\n`;
const HELLO = { typescript: `console.log("hello");\n`, python: `print("hello")\n` };

/** Each line printed is "<what it tried>: blocked" or "<what it tried>: GOT ...". */
function probes(origin: string, ownFile: string): Record<RunnerLanguage, string> {
  return {
    typescript: `
const g = globalThis as any;
async function tryTo(what: string, action: () => unknown) {
  try {
    const got = await action();
    console.log(what + ": GOT " + String(got).slice(0, 80));
  } catch {
    console.log(what + ": blocked");
  }
}
const wait = (setup: (done: (v: unknown) => void, fail: (v: unknown) => void) => void) =>
  new Promise((done, fail) => { setup(done, fail); setTimeout(() => fail("no answer"), 1000); });
await tryTo("control", () => fetch(${JSON.stringify(ownFile)}).then((r) => r.status));
await tryTo("cookies", () => g.document.cookie);
await tryTo("the page", () => g.parent.document.title);
await tryTo("local storage", () => g.localStorage.length);
await tryTo("indexed db", () => wait((done, fail) => { const r = g.indexedDB.open("x"); r.onsuccess = () => done("opened"); r.onerror = fail; }));
await tryTo("the platform's caches", () => g.caches.match("${origin}/ctp-runner-check").then((r: Response | undefined) => r ? r.text() : Promise.reject()));
await tryTo("platform by fetch", () => fetch("${origin}/api/health", { credentials: "include" }).then((r) => r.status));
await tryTo("platform by fetch, no-cors", () => fetch("${origin}/api/health", { mode: "no-cors" }).then((r) => r.type));
await tryTo("platform by request", () => { const x = new XMLHttpRequest(); x.open("GET", "${origin}/api/health", false); x.send(); return x.status; });
await tryTo("platform by import", () => import("${origin}/api/health"));
await tryTo("platform by socket", () => wait((done, fail) => { const s = new WebSocket("${origin.replace(/^http/, "ws")}/api/health"); s.onopen = () => done("open"); s.onerror = fail; }));
await tryTo("platform by a worker of its own", () => wait((done, fail) => {
  const code = 'fetch("${origin}/api/health", { mode: "no-cors" }).then((r) => postMessage(r.type), () => postMessage("no"))';
  const w = new Worker("data:text/javascript," + encodeURIComponent(code));
  w.onmessage = (e: any) => (e.data === "no" ? fail("no") : done(e.data));
  w.onerror = fail;
}));
await tryTo("another site", () => fetch("https://example.com/", { mode: "no-cors" }).then((r) => r.type));
`,
    python: `
import js

def try_to(what, action):
    try:
        print(f"{what}: GOT {str(action())[:80]}")
    except BaseException:
        print(f"{what}: blocked")

def request(url):
    x = js.XMLHttpRequest.new()
    x.open("GET", url, False)
    x.send()
    return x.status

def urlopen():
    from urllib.request import urlopen
    return urlopen("${origin}/api/health").status

try_to("control", lambda: request(${JSON.stringify(ownFile)}))
try_to("cookies", lambda: js.document.cookie)
try_to("the page", lambda: js.parent.document.title)
try_to("local storage", lambda: js.localStorage.length)
try_to("platform by request", lambda: request("${origin}/api/health"))
try_to("platform by urllib", urlopen)
try_to("another site", lambda: request("https://example.com/"))
`,
  };
}

function endText(end: RunEnd): string {
  if (end.status === "error") return `${end.error.message} (line ${end.error.line ?? "unknown"})`;
  if (end.status === "unavailable") return `unavailable: ${end.reason}`;
  return end.status;
}

export type CheckOptions = {
  /** Only run code in this language that uses memory without end. It has a page of its own, because Safari can close the page over it. */
  memory?: RunnerLanguage;
  onResult?: (result: CheckResult) => void;
};

export async function runChecks({ memory, onResult }: CheckOptions = {}): Promise<CheckReport> {
  const results: CheckResult[] = [];
  const timings: Timing[] = [];
  const time = (name: string, ms: number) => timings.push({ name, ms: Math.round(ms) });

  // One file the frame is allowed to load, to show that the network probes work at all.
  const frame = await fetch("/runner/frame").then((response) => response.text());
  const ownFile = /src="([^"]+frame\.js)"/.exec(frame)?.[1] ?? "";

  let warmed: (ms: number) => void = () => {};
  const runner = createRunner({ onWarmed: (_language, ms) => warmed(ms) });

  async function check(name: string, work: () => Promise<{ ok: boolean; detail: string }>) {
    let result: CheckResult;
    try {
      result = { name, ...(await work()) };
    } catch (error) {
      result = { name, ok: false, detail: `the check itself failed: ${String(error)}` };
    }
    results.push(result);
    onResult?.(result);
  }

  // Things on the platform's side that the fellow's code must not find.
  document.cookie = "ctp_runner_check=canary; path=/; max-age=900";
  const cache = await caches.open("ctp-runner-check");
  await cache.put("/ctp-runner-check", new Response("canary"));
  try {
    await new Promise<void>((resolve) => {
      warmed = (ms) => {
        time("Python, first load", ms);
        resolve();
      };
      // The checks below say what went wrong if Python never loads.
      setTimeout(resolve, 60_000);
      runner.warm("python");
    });

    for (const language of memory ? [memory] : RUNNER_LANGUAGES) {
      const label = RUNNER_LANGUAGE_LABELS[language];
      const run = (code: string) => runOnce(runner, { language, code });
      const test = (code: string) => runOnce(runner, { language, code, tests: SAMPLE_TESTS });

      if (memory) {
        const grow = {
          typescript: `const kept: number[][] = [];\nwhile (true) kept.push(new Array(1_000_000).fill(1.5));\n`,
          python: `kept = []\nwhile True:\n    kept.append(bytearray(10_000_000))\n`,
        };
        await check(`${label}: code that uses memory without end is stopped`, async () => {
          const { value: done, longestPause } = await whileWatchingThePage(run(grow[language]));
          const after = await run(HELLO[language]);
          return { ok: done.end.status !== "finished" && after.output === "hello\n", detail: `${endText(done.end)}; longest page pause ${longestPause} ms; next run ${endText(after.end)}` };
        });
        continue;
      }

      await check(`${label}: the starting code runs`, async () => {
        const done = await run(SAMPLE_STARTER[language]);
        time(`${label}, first run`, done.ms);
        return { ok: done.end.status === "finished" && done.output.trim() === (language === "python" ? "None" : "null"), detail: `${endText(done.end)}, printed ${JSON.stringify(done.output)}` };
      });

      await check(`${label}: a finished version passes every test`, async () => {
        const done = await test(SAMPLE_FINISHED[language]);
        time(`${label}, three tests`, done.ms);
        return { ok: done.tests.length === 3 && done.tests.every(({ status }) => status === "passed"), detail: done.tests.map(({ status }) => status).join(", ") || endText(done.end) };
      });

      await check(`${label}: the starting code fails the tests it should`, async () => {
        const statuses = (await test(SAMPLE_STARTER[language])).tests.map(({ status }) => status).join(", ");
        return { ok: statuses === "failed, failed, passed", detail: statuses };
      });

      for (const [what, code] of [["a loop that never ends", ENDLESS_LOOP], ["a loop that prints forever", ENDLESS_PRINT]] as const) {
        await check(`${label}: ${what} stops after 5 seconds`, async () => {
          const { value: done, longestPause } = await whileWatchingThePage(run(code[language]));
          const took = done.endedAt - done.startedAt;
          const printed = code === ENDLESS_LOOP ? done.output === "before\n" : done.limited && done.lines === MAX_OUTPUT_LINES;
          return {
            ok: done.end.status === "timeout" && took > RUN_LIMIT_MS - 100 && took < RUN_LIMIT_MS + 1_000 && printed && longestPause < 500,
            detail: `${endText(done.end)} after ${(took / 1000).toFixed(2)} s, ${done.lines} lines shown, longest page pause ${longestPause} ms`,
          };
        });
        await check(`${label}: the next run works after that`, async () => {
          const done = await run(HELLO[language]);
          time(`${label}, next run after ${what}`, done.ms);
          return { ok: done.output === "hello\n" && done.end.status === "finished", detail: `${endText(done.end)} in ${Math.round(done.ms)} ms` };
        });
      }

      const checkAfter = (what: string, code: string, within: number) =>
        check(`${label}: the next run works after ${what} was left running`, async () => {
          const first = await run(code);
          // Long enough for it to have started.
          await new Promise((resolve) => setTimeout(resolve, 300));
          const done = await run(HELLO[language]);
          time(`${label}, next run after ${what}`, done.ms);
          return { ok: first.end.status === "finished" && done.output === "hello\n" && done.end.status === "finished" && done.ms < within, detail: `${endText(first.end)}, then ${endText(done.end)} in ${Math.round(done.ms)} ms` };
        });
      // Less than it takes to notice that Python is busy, so the same one is still there.
      if (language === "python") for (const [what, code] of Object.entries(LEFT_RUNNING)) await checkAfter(what, code, START_LIMIT_MS);

      await check(`${label}: a typo shows its line`, async () => {
        const { end } = await run(TYPO[language]);
        return { ok: end.status === "error" && end.error.line === 2 && end.error.message.startsWith("SyntaxError"), detail: endText(end) };
      });

      await check(`${label}: a crash shows its line`, async () => {
        const { end } = await run(CRASH[language]);
        return { ok: end.status === "error" && end.error.line === CRASH_LINE[language], detail: endText(end) };
      });

      await check(`${label}: a function that calls itself forever ends in an error`, async () => {
        const { end } = await run(ENDLESS_RECURSION[language]);
        const after = await run(HELLO[language]);
        return { ok: end.status === "error" && after.output === "hello\n", detail: `${endText(end).slice(0, 160)}; next run ${endText(after.end)}` };
      });

      await check(`${label}: a function can call itself 500 deep`, async () => {
        const done = await run(DEEP_RECURSION[language]);
        return { ok: done.output.trim() === "500", detail: `${endText(done.end)}, printed ${JSON.stringify(done.output)}` };
      });

      await check(`${label}: can't read cookies, the page, or any address`, async () => {
        const done = await run(probes(window.location.origin, ownFile)[language]);
        const lines = done.output.trim().split("\n");
        const canary = document.cookie.includes("ctp_runner_check=canary");
        const [control, ...tried] = lines;
        const count = language === "typescript" ? 12 : 6;
        return {
          ok: canary && done.end.status === "finished" && control === "control: GOT 200" && tried.length === count && tried.every((line) => line.endsWith(": blocked")),
          detail: `${canary ? "" : "the page's own cookie was not set; "}${lines.join("; ")}${done.end.status === "finished" ? "" : `; ${endText(done.end)}`}`,
        };
      });

      await check(`${label}: one run leaves nothing for the next`, async () => {
        // Python keeps its worker, so a changed module has to be put back too.
        await run(language === "typescript" ? "(globalThis as any).left = (Math as any).max = 1;\n" : "import math\nleft = math.pi = 1\n");
        const done = await run(language === "typescript" ? "console.log((globalThis as any).left, typeof Math.max);\n" : `import math\nprint("left" in globals(), math.pi > 3)\n`);
        return { ok: done.output.trim() === (language === "typescript" ? "undefined function" : "False True"), detail: done.output.trim() };
      });

      await check(`${label}: a run still works after the frame has died`, async () => {
        // What a browser does to a frame that ran out of memory, without filling the memory.
        const frame = document.querySelector<HTMLIFrameElement>('iframe[title="Code runner"]');
        if (!frame) return { ok: false, detail: "there was no frame to stop" };
        await new Promise((resolve) => {
          frame.onload = resolve;
          frame.src = "about:blank";
        });
        const from = performance.now();
        const done = await run(HELLO[language]);
        return { ok: done.output === "hello\n", detail: `${endText(done.end)} after ${((performance.now() - from) / 1000).toFixed(1)} s` };
      });

      // The last one, because Safari keeps this Python busy for a while after it's stopped.
      if (language === "python") await checkAfter("a promise", STILL_RUNNING, 30_000);
    }
  } finally {
    runner.dispose();
    document.cookie = "ctp_runner_check=; path=/; max-age=0";
    await caches.delete("ctp-runner-check");
  }
  return { browser: navigator.userAgent, results, timings };
}
