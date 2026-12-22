// Runs TypeScript inside the locked frame. One worker is used for one run, so a
// run never sees what an earlier one left behind.

import { matchesExpected } from "../compare";
import { clip, formatLogArguments, formatValue } from "../format";
import { createOutput } from "../output";
import type { FrameToWorker, RunEvent, RunnerTests, RunRequest, TestResult, WorkerToFrame } from "../protocol";
import { compileTypeScript, describeError } from "../typescript";
import { takeMessagePort } from "./worker-port";

const port = takeMessagePort<FrameToWorker, WorkerToFrame>();
const send = (event: RunEvent) => port.post({ type: "event", event });
const output = createOutput(send);

// ---------------------------------------------------------------------------
// console and timers
// ---------------------------------------------------------------------------

const print = (stream: "out" | "err") => (...args: unknown[]) => output.write(stream, `${clip(formatLogArguments(args), 20_000)}\n`);
Object.assign(console, {
  log: print("out"),
  info: print("out"),
  debug: print("out"),
  table: print("out"),
  dir: print("out"),
  warn: print("err"),
  error: print("err"),
});

// A run is over when its code has finished and no timer it set is still waiting.
const waiting = new Set<number>();
let whenIdle: (() => void) | null = null;
const realSetTimeout = self.setTimeout.bind(self);
const realClearTimeout = self.clearTimeout.bind(self);
const realClearInterval = self.clearInterval.bind(self);
const settle = () => realSetTimeout(() => waiting.size === 0 && whenIdle?.(), 0);

Object.assign(self, {
  setTimeout: (callback: (...args: unknown[]) => void, delay?: number, ...args: unknown[]) => {
    const id = realSetTimeout(() => {
      waiting.delete(id);
      try {
        callback(...args);
      } finally {
        settle();
      }
    }, delay);
    waiting.add(id);
    return id;
  },
  clearTimeout: (id?: number) => {
    realClearTimeout(id);
    if (id !== undefined && waiting.delete(id)) settle();
  },
  clearInterval: (id?: number) => {
    realClearInterval(id);
    if (id !== undefined && waiting.delete(id)) settle();
  },
});
const realSetInterval = self.setInterval.bind(self);
Object.assign(self, {
  setInterval: (callback: (...args: unknown[]) => void, delay?: number, ...args: unknown[]) => {
    const id = realSetInterval(() => callback(...args), delay);
    waiting.add(id);
    return id;
  },
});

// ---------------------------------------------------------------------------
// One run
// ---------------------------------------------------------------------------

const GETTER = "__ctpRunnerFunction";

async function runTests(tests: RunnerTests, moduleUrl: string) {
  const name = tests.function.typescript;
  const fn = (self as unknown as Record<string, () => unknown>)[GETTER]?.();
  for (const [index, test] of tests.tests.entries()) {
    const expected = formatValue(test.expected);
    send({ type: "test-started", index });
    let result: TestResult;
    if (typeof fn !== "function") {
      const message = `There's no function called ${name}. Keep the name the problem gave it.`;
      result = { status: "error", expected, error: { message, line: null } };
    } else {
      try {
        const input = structuredClone(test.input);
        const got: unknown = await (fn as (...args: unknown[]) => unknown)(...tests.params.map((param) => input[param]));
        result = { status: matchesExpected(got, test.expected) ? "passed" : "failed", got: formatValue(got), expected };
      } catch (thrown) {
        result = { status: "error", expected, error: describeError(thrown, moduleUrl, formatValue) };
      }
    }
    send({ type: "test-finished", index, result });
  }
}

async function run({ code, tests }: RunRequest) {
  const compiled = compileTypeScript(code);
  if (!compiled.ok) {
    send({ type: "ended", end: { status: "error", error: compiled.error } });
    return;
  }
  // The getter goes after the last line, so it moves no line numbers. A module
  // is always strict, and top-level await works in it.
  const name = tests?.function.typescript;
  const getter = name ? `\nself.${GETTER} = () => typeof ${name} === "undefined" ? undefined : ${name};` : "";
  const moduleUrl = URL.createObjectURL(new Blob([compiled.js, getter], { type: "text/javascript" }));

  let ended = false;
  const fail = (thrown: unknown) => {
    if (ended) return;
    ended = true;
    send({ type: "ended", end: { status: "error", error: describeError(thrown, moduleUrl, formatValue) } });
  };
  // Errors from a timer or a promise that nobody awaited.
  self.addEventListener("error", (event) => {
    event.preventDefault();
    fail(event.error ?? new Error(event.message));
  });
  self.addEventListener("unhandledrejection", (event) => {
    event.preventDefault();
    fail(event.reason);
  });

  send({ type: "started" });
  try {
    await import(/* @vite-ignore */ moduleUrl);
    if (tests) await runTests(tests, moduleUrl);
  } catch (thrown) {
    fail(thrown);
    return;
  }
  await new Promise<void>((resolve) => {
    whenIdle = resolve;
    settle();
  });
  if (!ended) {
    ended = true;
    send({ type: "ended", end: { status: "finished" } });
  }
}

port.listen((message) => {
  if (message.type === "load") port.post({ type: "loaded" });
  else void run(message.request);
});
