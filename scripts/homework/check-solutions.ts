// Runs each finished solution against its tests, in both languages, with the
// same Python harness and TypeScript step the page uses.

import { readFileSync } from "node:fs";
import { loadPyodide } from "pyodide";

import { matchesExpected } from "../../lib/runner/compare";
import { formatValue } from "../../lib/runner/format";
import type { RunnerError, RunnerLanguage, RunnerTest, TestResult } from "../../lib/runner/protocol";
import { compileTypeScript } from "../../lib/runner/typescript";
import type { ParsedProblem, ProblemFolder } from "../../lib/homework/problem-files";
import { languagesOf } from "../../lib/homework/questions";

type PythonHarness = { load(source: string): string; call(name: string, args: string, expected: string): string };

/** One function to check: a code problem's, or that of a question in a set. `place` is where its files are. */
type Unit = { place: string; languages: RunnerLanguage[]; names: Partial<Record<RunnerLanguage, string>>; starters: string; params: string[]; tests: RunnerTest[]; solution: Partial<Record<RunnerLanguage, string | null>>; /** What fellows read. */ prompt: string };

function unitsOf({ starters, testParams, tests, solution, prompt, questionSet }: ParsedProblem): Unit[] {
  const own: Unit[] = starters
    ? [{ place: "", languages: ["typescript", "python"], names: { typescript: starters.typescript.functionName, python: starters.python.functionName }, starters: `${starters.typescript.code}\n${starters.python.code}`, params: testParams, tests, solution: solution ?? {}, prompt }]
    : [];
  const questions = (questionSet?.questions ?? []).flatMap((question, index): Unit[] => {
    if (question.type !== "code") return [];
    const { typescript, python } = question.starters;
    return [{ place: `code/${String(index + 1).padStart(2, "0")}/`, languages: languagesOf(question), names: { typescript: typescript?.functionName, python: python?.functionName }, starters: `${typescript?.code ?? ""}\n${python?.code ?? ""}`, params: question.params, tests: question.tests, solution: questionSet!.key[index]!.solution ?? {}, prompt: question.prompt }];
  });
  return [...own, ...questions];
}

let loaded = 0;

async function checkTypeScript(unit: Unit, source: string): Promise<string[]> {
  const compiled = compileTypeScript(source);
  if (!compiled.ok) return [`solution.ts, line ${compiled.error.line}: ${compiled.error.message}`];
  const name = unit.names.typescript!;
  // The number makes each address new. Node keeps a module it has seen, with whatever it remembered.
  const code = `${compiled.js}\nexport const __solution = typeof ${name} === "undefined" ? undefined : ${name};\n// ${(loaded += 1)}`;
  const { __solution: solution } = (await import(`data:text/javascript,${encodeURIComponent(code)}`)) as { __solution?: (...args: unknown[]) => unknown };
  if (typeof solution !== "function") return [`solution.ts has no function called ${name}.`];
  const errors: string[] = [];
  for (const test of unit.tests) {
    const input = structuredClone(test.input);
    const got = await solution(...unit.params.map((param) => input[param]));
    if (!matchesExpected(got, test.expected)) errors.push(`solution.ts fails "${test.name}": got ${formatValue(got)}, expected ${formatValue(test.expected)}.`);
  }
  return errors;
}

function checkPython(harness: PythonHarness, unit: Unit, source: string): string[] {
  const { error } = JSON.parse(harness.load(source)) as { error: RunnerError | null };
  if (error) return [`solution.py, line ${error.line}: ${error.message}`];
  const errors: string[] = [];
  for (const test of unit.tests) {
    const args = JSON.stringify(unit.params.map((param) => test.input[param]));
    const result = JSON.parse(harness.call(unit.names.python!, args, JSON.stringify(test.expected))) as TestResult;
    if (result.status === "failed") errors.push(`solution.py fails "${test.name}": got ${result.got}, expected ${result.expected}.`);
    if (result.status === "error") errors.push(`solution.py fails "${test.name}": ${result.error.message}`);
  }
  return errors;
}

/** Problems with the solutions, by folder. Empty when every solution passes every test. */
export async function checkSolutions(folders: { disk: ProblemFolder; problem: ParsedProblem }[]): Promise<Record<string, string[]>> {
  const code = folders.map(({ disk, problem }) => ({ folder: disk.folder, units: unitsOf(problem) })).filter(({ units }) => units.length > 0);
  const out: Record<string, string[]> = {};
  if (code.length === 0) return out;

  const pyodide = await loadPyodide();
  const harnessFile = new URL("../../lib/runner/frame/harness.py", import.meta.url);
  const harness = (pyodide.runPython(readFileSync(harnessFile, "utf8")) as (emit: () => void) => PythonHarness)(() => {});

  for (const { folder, units } of code) {
    const errors: string[] = [];
    for (const unit of units) {
      const { typescript = null, python = null } = unit.solution;
      const found = [
        ...(!unit.languages.includes("typescript") ? [] : typescript === null ? ["There's no staff/solution.ts to check the tests with."] : await checkTypeScript(unit, typescript)),
        ...(!unit.languages.includes("python") ? [] : python === null ? ["There's no staff/solution.py to check the tests with."] : checkPython(harness, unit, python)),
      ];
      // A line of the solution that isn't in the starting code must not be in what fellows read.
      for (const line of `${typescript ?? ""}\n${python ?? ""}`.split("\n").map((text) => text.trim())) {
        if (line.length >= 12 && !unit.starters.includes(line) && unit.prompt.includes(line)) found.push(`${unit.place ? "questions.md" : "problem.md"} repeats a line of the solution: ${line}`);
      }
      errors.push(...found.map((error) => (unit.place ? `${unit.place} ${error}` : error)));
    }
    if (errors.length > 0) out[folder] = errors;
  }
  return out;
}
