"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { createRunner, type RunHandle, type RunInput, type Runner } from "./client";
import type { OutputStream, RunEnd, RunnerLanguage, TestResult } from "./protocol";

export type RunView = {
  kind: "run" | "tests";
  phase: "loading" | "running" | "ended";
  output: { stream: OutputStream; text: string }[];
  outputLimited: boolean;
  /** By position in the problem's tests. Empty until each one finishes. */
  tests: (TestResult | undefined)[];
  end: RunEnd | null;
};

const fresh = (kind: RunView["kind"]): RunView => ({ kind, phase: "loading", output: [], outputLimited: false, tests: [], end: null });

function append(output: RunView["output"], { stream, text }: { stream: OutputStream; text: string }): RunView["output"] {
  const last = output.at(-1);
  return last?.stream === stream ? [...output.slice(0, -1), { stream, text: last.text + text }] : [...output, { stream, text }];
}

/** The runner for one code box. The locked frame opens on the first run, or earlier with warm(). */
export function useRunner(makeRunner: () => Runner = createRunner): {
  view: RunView | null;
  busy: boolean;
  run(input: RunInput): void;
  stop(): void;
  clear(): void;
  warm(language: RunnerLanguage): void;
} {
  const runner = useRef<Runner | null>(null);
  const current = useRef<RunHandle | null>(null);
  const [view, setView] = useState<RunView | null>(null);
  const make = useRef(makeRunner);

  const getRunner = useCallback(() => (runner.current ??= make.current()), []);

  useEffect(
    () => () => {
      runner.current?.dispose();
      runner.current = null;
    },
    [],
  );

  const run = useCallback(
    (input: RunInput) => {
      let state = fresh(input.tests ? "tests" : "run");
      setView(state);
      // Up to 1,000 lines can arrive at once, so the page draws once a frame at most.
      let drawing = 0;
      const draw = () => {
        drawing = 0;
        setView(state);
      };
      const handle = getRunner().run(input, (event) => {
        if (current.current !== handle) return;
        if (event.type === "started") state = { ...state, phase: "running" };
        else if (event.type === "output") state = { ...state, output: append(state.output, event) };
        else if (event.type === "output-limit") state = { ...state, outputLimited: true };
        else if (event.type === "test-finished") {
          const tests = [...state.tests];
          tests[event.index] = event.result;
          state = { ...state, tests };
        } else if (event.type === "ended") {
          cancelAnimationFrame(drawing);
          state = { ...state, phase: "ended", end: event.end };
          draw();
          return;
        }
        drawing ||= requestAnimationFrame(draw);
      });
      current.current = handle;
    },
    [getRunner],
  );

  return {
    view,
    busy: view !== null && view.phase !== "ended",
    run,
    stop: useCallback(() => current.current?.stop(), []),
    clear: useCallback(() => setView(null), []),
    warm: useCallback((language) => getRunner().warm(language), [getRunner]),
  };
}
