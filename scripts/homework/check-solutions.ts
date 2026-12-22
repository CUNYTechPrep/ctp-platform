// Runs each finished solution against its tests, in both languages, with the
// same Python harness and TypeScript step the page uses.

import { readFileSync } from "node:fs";
import { loadPyodide } from "pyodide";

import { matchesExpected } from "../../lib/runner/compare";
import { formatValue } from "../../lib/runner/format";
import type { RunnerError, TestResult } from "../../lib/runner/protocol";
import { compileTypeScript } from "../../lib/runner/typescript";
import type { ParsedProblem } from "../../lib/homework/problem-files";
import type { FolderOnDisk } from "./read-folder";

type PythonHarness = { load(source: string): string; call(name: string, args: string, expected: string): string };

let loaded = 0;

async function checkTypeScript(problem: ParsedProblem, source: string): Promise<string[]> {
  const compiled = compileTypeScript(source);
  if (!compiled.ok) return [`solution.ts, line ${compiled.error.line}: ${compiled.error.message}`];
  const name = problem.starters!.typescript.functionName;
  // The number makes each address new. Node keeps a module it has seen, with whatever it remembered.
  const code = `${compiled.js}\nexport const __solution = typeof ${name} === "undefined" ? undefined : ${name};\n// ${(loaded += 1)}`;
  const { __solution: solution } = (await import(`data:text/javascript,${encodeURIComponent(code)}`)) as { __solution?: (...args: unknown[]) => unknown };
  if (typeof solution !== "function") return [`solution.ts has no function called ${name}.`];
  const errors: string[] = [];
  for (const test of problem.tests) {
    const input = structuredClone(test.input);
    const got = await solution(...problem.testParams.map((param) => input[param]));
    if (!matchesExpected(got, test.expected)) errors.push(`solution.ts fails "${test.name}": got ${formatValue(got)}, expected ${formatValue(test.expected)}.`);
  }
  return errors;
}

function checkPython(harness: PythonHarness, problem: ParsedProblem, source: string): string[] {
  const { error } = JSON.parse(harness.load(source)) as { error: RunnerError | null };
  if (error) return [`solution.py, line ${error.line}: ${error.message}`];
  const errors: string[] = [];
  for (const test of problem.tests) {
    const args = JSON.stringify(problem.testParams.map((param) => test.input[param]));
    const result = JSON.parse(harness.call(problem.starters!.python.functionName, args, JSON.stringify(test.expected))) as TestResult;
    if (result.status === "failed") errors.push(`solution.py fails "${test.name}": got ${result.got}, expected ${result.expected}.`);
    if (result.status === "error") errors.push(`solution.py fails "${test.name}": ${result.error.message}`);
  }
  return errors;
}

/** Problems with the solutions, by folder. Empty when every solution passes every test. */
export async function checkSolutions(folders: { disk: FolderOnDisk; problem: ParsedProblem }[]): Promise<Record<string, string[]>> {
  const code = folders.filter(({ problem }) => problem.starters !== null);
  const out: Record<string, string[]> = {};
  if (code.length === 0) return out;

  const pyodide = await loadPyodide();
  const harnessFile = new URL("../../lib/runner/frame/harness.py", import.meta.url);
  const harness = (pyodide.runPython(readFileSync(harnessFile, "utf8")) as (emit: () => void) => PythonHarness)(() => {});

  for (const { disk, problem } of code) {
    const { typescript, python } = disk.solutions;
    const errors = [
      ...(typescript === null ? ["There's no staff/solution.ts to check the tests with."] : await checkTypeScript(problem, typescript)),
      ...(python === null ? ["There's no staff/solution.py to check the tests with."] : checkPython(harness, problem, python)),
    ];
    // A line of the solution that isn't in the starting code must not be in what fellows read.
    const starters = `${problem.starters!.typescript.code}\n${problem.starters!.python.code}`;
    for (const line of `${typescript ?? ""}\n${python ?? ""}`.split("\n").map((text) => text.trim())) {
      if (line.length >= 12 && !starters.includes(line) && problem.prompt.includes(line)) errors.push(`problem.md repeats a line of the solution: ${line}`);
    }
    if (errors.length > 0) out[disk.folder] = errors;
  }
  return out;
}
