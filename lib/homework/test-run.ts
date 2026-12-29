// How the tests went, for the interviewer. The tests run in the fellow's
// browser, so the platform only has the browser's word for it. It sends how each
// one went and no words. The names come from the problem. No server code here,
// so the page can use it.

import type { RunnerLanguage, TestResult } from "../runner/protocol";
import type { RunView } from "../runner/use-runner";

export const TEST_OUTCOMES = ["passed", "failed", "error", "timeout", "not-run"] as const satisfies readonly TestResult["status"][];
export type TestOutcome = (typeof TEST_OUTCOMES)[number];
/** Far more than any problem has. */
export const MAX_TESTS = 200;

/** One press of Run tests: how each test went, in the problem's order, and which code it was for. */
export type TestRun = { versionId: string; codeMark: string; outcomes: TestOutcome[] };

/** The same for the same code. It only tells if the code changed since the run, so it doesn't have to be safe from anyone. */
export function markCode(language: RunnerLanguage, code: string): string {
  let [one, two] = [0xdeadbeef, 0x41c6ce57];
  for (const character of `${language}\n${code}`) {
    const point = character.codePointAt(0)!;
    one = Math.imul(one ^ point, 2654435761);
    two = Math.imul(two ^ point, 1597334677);
  }
  return `${(one >>> 0).toString(16)}-${(two >>> 0).toString(16)}`;
}

/** Null until it's over, and when the runner itself broke or they stopped it. That says nothing about the code. */
export function outcomesOf(view: RunView | null, count: number): TestOutcome[] | null {
  const end = view?.kind === "tests" ? view.end?.status : undefined;
  if (end !== "finished" && end !== "error" && end !== "timeout") return null;
  return Array.from({ length: count }, (_, index) => view!.tests[index]?.status ?? "not-run");
}

const IN_WORDS: Record<TestOutcome, string> = { passed: "passes", failed: "fails", error: "fails, because the code stops with an error", timeout: "fails, because it runs out of time", "not-run": "didn't run" };

/** Each test and how it went, for Haiku. */
export const describeTests = (tests: { name: string; outcome: TestOutcome }[]): string => tests.map(({ name, outcome }) => `- ${name}: ${IN_WORDS[outcome]}`).join("\n");
