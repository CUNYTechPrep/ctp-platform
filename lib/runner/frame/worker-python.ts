// Runs Python inside the locked frame, with Pyodide. Starting Python takes a few
// seconds, so one worker serves many runs. Each run gets an empty namespace.

import { createOutput, type OutputWriter } from "../output";
import type { FrameToWorker, RunEnd, RunEvent, RunnerError, RunRequest, TestResult, WorkerToFrame } from "../protocol";
import HARNESS from "./harness.py?raw";
import { takeMessagePort } from "./worker-port";

type Harness = {
  load(source: string): string;
  call(name: string, args: string, expected: string): string;
  finish(): void;
};
type Pyodide = { runPython(code: string): (emit: (stream: "out" | "err", text: string) => void) => Harness };
type PyodideModule = { loadPyodide(options: { indexURL: string }): Promise<Pyodide> };

const port = takeMessagePort<FrameToWorker, WorkerToFrame>();
const send = (event: RunEvent) => port.post({ type: "event", event });

let harness: Harness | null = null;
let output: OutputWriter = createOutput(send);

// Timers the code sets, so they can go when its run is over.
const timers = new Set<number>();
const scope = self as unknown as Record<"setTimeout" | "setInterval", (...args: unknown[]) => number>;
for (const name of ["setTimeout", "setInterval"] as const) {
  const set = scope[name].bind(self);
  scope[name] = (...args) => {
    const id = set(...args);
    timers.add(id);
    return id;
  };
}

/**
 * What the code left for later never starts. It could loop forever, and then the next run waits for a new Python. Safari
 * also keeps a Python like that busy after it's stopped, and a new frame can take half a minute to open.
 */
function dropWhatIsLeft() {
  for (const id of timers) clearTimeout(id);
  timers.clear();
  try {
    harness?.finish();
  } catch {
    // The next run still gets a new Python when this one is busy.
  }
}

async function load(assetBase: string) {
  try {
    const { loadPyodide } = (await import(/* @vite-ignore */ `${assetBase}pyodide.mjs`)) as PyodideModule;
    const pyodide = await loadPyodide({ indexURL: assetBase });
    harness = pyodide.runPython(HARNESS)((stream, text) => output.write(stream, text));
    port.post({ type: "loaded" });
  } catch (error) {
    port.post({ type: "load-failed", reason: error instanceof Error ? error.message : String(error) });
  }
}

function run({ code, tests }: RunRequest) {
  if (!harness) return;
  output = createOutput(send);
  send({ type: "started" });
  try {
    const { error } = JSON.parse(harness.load(code)) as { error: RunnerError | null };
    if (error) {
      send({ type: "ended", end: { status: "error", error } });
      return;
    }
    for (const [index, test] of (tests?.tests ?? []).entries()) {
      send({ type: "test-started", index });
      const args = JSON.stringify(tests!.params.map((param) => test.input[param]));
      const result = JSON.parse(harness.call(tests!.function.python, args, JSON.stringify(test.expected))) as TestResult;
      send({ type: "test-finished", index, result });
    }
    send({ type: "ended", end: { status: "finished" } });
  } catch (error) {
    // Python itself crashed, so the frame has to start a new one. Safari gives a
    // worker less room for nested calls than Python thinks it has, so code that
    // calls itself forever can end here in place of a RecursionError.
    harness = null;
    const reason = error instanceof Error ? error.message : String(error);
    const end: RunEnd = /call stack|recursion/i.test(reason)
      ? { status: "error", error: { message: "RecursionError: a function called itself too many times", line: null } }
      : { status: "unavailable", reason };
    port.post({ type: "event", broken: true, event: { type: "ended", end } });
  } finally {
    dropWhatIsLeft();
  }
}

port.listen((message) => {
  if (message.type === "load") void load(message.assetBase);
  else run(message.request);
});
