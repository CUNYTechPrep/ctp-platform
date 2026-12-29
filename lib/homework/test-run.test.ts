import { describe, expect, it } from "vitest";

import type { RunView } from "../runner/use-runner";
import { describeTests, markCode, outcomesOf } from "./test-run";

const view = (change: Partial<RunView>): RunView => ({ kind: "tests", phase: "ended", output: [], outputLimited: false, tests: [], activeTest: null, end: { status: "finished" }, ...change });
const error = { message: "TypeError", line: 1 };

describe("outcomesOf", () => {
  it("has one for every test, also for the ones that never started", () => {
    expect(outcomesOf(view({ tests: [{ status: "passed", got: "1", expected: "1" }, { status: "timeout", expected: "2" }] }), 3)).toEqual(["passed", "timeout", "not-run"]);
    expect(outcomesOf(view({ end: { status: "error", error } }), 2)).toEqual(["not-run", "not-run"]);
  });

  it.each([
    ["nothing ran", null],
    ["it's still running", view({ phase: "running", end: null })],
    ["it was Run, without the tests", view({ kind: "run" })],
    ["they stopped it", view({ end: { status: "stopped" } })],
    ["the runner broke", view({ end: { status: "unavailable", reason: "no worker" } })],
  ])("has nothing when %s", (_name, run) => expect(outcomesOf(run, 2)).toBeNull());
});

it("marks code by what it says and its language", () => {
  expect(markCode("python", "a = 1")).toBe(markCode("python", "a = 1"));
  expect(new Set([markCode("python", "a = 1"), markCode("python", "a = 2"), markCode("typescript", "a = 1"), markCode("python", " a = 1")]).size).toBe(4);
});

it("says each test's name and how it went, and nothing else", () => {
  expect(describeTests([{ name: "an empty list", outcome: "failed" }, { name: "two names", outcome: "passed" }])).toBe("- an empty list: fails\n- two names: passes");
});
