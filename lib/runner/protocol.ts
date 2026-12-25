// Messages between the page, the locked frame and the worker inside it, and the
// limits they keep to. Everything that comes back from the frame is untrusted
// text: the page shows it, and never runs it or renders it as HTML.

export const RUNNER_LANGUAGES = ["typescript", "python"] as const;
export type RunnerLanguage = (typeof RUNNER_LANGUAGES)[number];

export const RUNNER_LANGUAGE_LABELS: Record<RunnerLanguage, string> = {
  typescript: "TypeScript",
  python: "Python",
};

/** How long a run, or one test, may take. Loading Python is not counted. */
export const RUN_LIMIT_MS = 5_000;
/**
 * How long a Python that is already loaded has to start a run. It's ready, so it
 * starts at once, unless code from the last run is still busy in there.
 */
export const START_LIMIT_MS = 2_000;
/** How long loading a language may take before the page says it could not load. */
export const LOAD_LIMIT_MS = 90_000;
export const MAX_OUTPUT_LINES = 1_000;
export const MAX_OUTPUT_CHARS = 200_000;
/** A run that prints without line breaks is stopped by this instead. */
export const MAX_OUTPUT_WRITES = 10_000;
export const MAX_VALUE_CHARS = 2_000;

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export type RunnerTest = {
  name: string;
  note?: string;
  input: Record<string, JsonValue>;
  expected: JsonValue;
};

/** The tests of one problem, in the shape of its tests.json. */
export type RunnerTests = {
  function: Record<RunnerLanguage, string>;
  params: string[];
  tests: RunnerTest[];
};

export type RunRequest = {
  id: number;
  language: RunnerLanguage;
  code: string;
  /** Set for Run tests, left out for Run. */
  tests?: RunnerTests;
};

export type RunnerError = {
  /** One line, the way the language says it: "TypeError: x is not a function". */
  message: string;
  /** Line in the person's own code, counted from 1, when it is known. */
  line: number | null;
};

export type TestResult =
  | { status: "passed"; got: string; expected: string }
  | { status: "failed"; got: string; expected: string }
  | { status: "error"; error: RunnerError; expected: string }
  | { status: "timeout"; expected: string }
  /** An earlier test ran out of time or was stopped, so this one never started. */
  | { status: "not-run"; expected: string };

export type OutputStream = "out" | "err";

export type RunEnd =
  | { status: "finished" }
  | { status: "error"; error: RunnerError }
  | { status: "timeout" }
  | { status: "stopped" }
  /** The runner itself failed: a file did not load, or the language crashed. */
  | { status: "unavailable"; reason: string };

/** Worker to frame, and frame to page (which adds the run's id). */
export type RunEvent =
  | { type: "loading" }
  | { type: "started" }
  | { type: "output"; stream: OutputStream; text: string }
  | { type: "output-limit" }
  | { type: "test-started"; index: number }
  | { type: "test-finished"; index: number; result: TestResult }
  | { type: "ended"; end: RunEnd };

export type PageToFrame =
  | { type: "warm"; language: RunnerLanguage }
  | { type: "run"; request: RunRequest }
  | { type: "stop"; id: number }
  /** Asks if the frame is still there. */
  | { type: "ping" };

export type FrameToPage = { type: "ready" } | { type: "pong" } | { type: "warmed"; language: RunnerLanguage; ms: number } | { type: "event"; id: number; event: RunEvent };

export type FrameToWorker = { type: "load"; assetBase: string } | { type: "run"; request: RunRequest };
export type WorkerToFrame =
  | { type: "loaded" }
  | { type: "load-failed"; reason: string }
  /** `broken` means that the worker can't be used again, for example because Python itself crashed. */
  | { type: "event"; event: RunEvent; broken?: boolean };

export function isRunnerLanguage(value: unknown): value is RunnerLanguage {
  return typeof value === "string" && (RUNNER_LANGUAGES as readonly string[]).includes(value);
}
