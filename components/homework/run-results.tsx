import { CheckCircle2, CircleDashed, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { formatLiteral } from "@/lib/runner/format";
import { MAX_OUTPUT_LINES, RUN_LIMIT_MS, type RunnerError, type RunnerLanguage, type RunnerTests, type TestResult } from "@/lib/runner/protocol";
import type { RunView } from "@/lib/runner/use-runner";
import { cn } from "@/lib/utils";

const SECONDS = RUN_LIMIT_MS / 1_000;

function ErrorLine({ error }: { error: RunnerError }) {
  return (
    <p className="font-mono text-sm break-words text-destructive">
      {error.line === null ? "" : `Line ${error.line}: `}
      {error.message}
    </p>
  );
}

/** One line that says how the run went. It is the only part a screen reader hears by itself. */
export function summarize(view: RunView | null, testCount: number, language: RunnerLanguage): string {
  if (!view) return testCount > 0 ? "Press Run to see what your code prints, or Run tests to check it." : "Press Run to see what your code prints.";
  if (view.phase === "loading") return language === "python" ? "Starting Python. The first time takes a few seconds." : "Starting.";
  if (view.phase === "running") return view.kind === "tests" ? "Running the tests." : "Running.";
  switch (view.end?.status) {
    case "timeout":
      return `Stopped after ${SECONDS} seconds. Is there a loop that never ends?`;
    case "stopped":
      return "Stopped.";
    case "unavailable":
      return "The code runner couldn't start or stopped working. Press the button again. Your code is still here.";
    case "error":
      return "Your code stopped with an error.";
    default: {
      if (view.kind === "run") return "Finished.";
      const passed = view.tests.filter((result) => result?.status === "passed").length;
      return `${passed} of ${testCount} tests pass.`;
    }
  }
}

function TestRow({ test, tests, language, result }: { test: RunnerTests["tests"][number]; tests: RunnerTests; language: RunnerLanguage; result: TestResult | undefined }) {
  const passed = result?.status === "passed";
  const Icon = !result || result.status === "not-run" ? CircleDashed : passed ? CheckCircle2 : XCircle;
  const label = !result || result.status === "not-run" ? "Not run" : passed ? "Pass" : result.status === "timeout" ? "Out of time" : "Fail";
  const rows: [string, string][] = tests.params.map((param) => [param, formatLiteral(test.input[param] ?? null, language)]);
  rows.push(["Expected", result?.expected ?? formatLiteral(test.expected, language)]);
  if (result && "got" in result && !passed) rows.push(["Got", result.got]);

  return (
    <li className="grid gap-2 rounded-md border p-3" data-test-status={result?.status ?? "none"}>
      <div className="flex items-center gap-2">
        <Icon className={cn("size-4 shrink-0", passed ? "text-success" : label === "Not run" ? "text-muted-foreground" : "text-destructive")} aria-hidden="true" />
        <span className="font-medium">{test.name}</span>
        <Badge variant={label === "Not run" ? "outline" : "secondary"} className={cn("ml-auto shrink-0", passed && "bg-success text-success-foreground hover:bg-success", !passed && label !== "Not run" && "bg-destructive text-destructive-foreground hover:bg-destructive")}>
          {label}
        </Badge>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        {rows.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="text-muted-foreground">{name}</dt>
            <dd className="font-mono break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {result?.status === "error" && <ErrorLine error={result.error} />}
      {result?.status === "timeout" && <p className="text-sm">It ran for {SECONDS} seconds without finishing.</p>}
      {test.note && result && !passed && result.status !== "not-run" && <p className="text-sm text-muted-foreground">Why this one: {test.note}.</p>}
    </li>
  );
}

export type RunResultsProps = {
  view: RunView | null;
  tests?: RunnerTests;
  language: RunnerLanguage;
  /** From Week 3 the tests start folded, because they answer things a fellow should ask first. */
  testsFolded?: boolean;
  label?: string;
  className?: string;
};

/** What came back from Run or Run tests. Everything the code printed is shown as plain text. */
export function RunResults({ view, tests, language, testsFolded = false, label = "Results", className }: RunResultsProps) {
  const cases = tests?.tests ?? [];
  const hasOutput = view !== null && view.output.length > 0;
  // Tests that never got a turn, because one before them ran out of time or the code itself failed.
  const ended = view?.kind === "tests" && view.phase === "ended";
  const resultFor = (index: number): TestResult | undefined => {
    if (view?.kind !== "tests") return undefined;
    const result = view.tests[index];
    if (result || !ended) return result;
    const expected = formatLiteral(cases[index]!.expected, language);
    // The code itself can run out of time before any test starts.
    return view.end?.status === "timeout" && index === view.activeTest ? { status: "timeout", expected } : { status: "not-run", expected };
  };

  return (
    <section aria-label={label} className={cn("grid min-w-0 gap-4 rounded-lg border bg-card p-4", className)}>
      <p role="status" className="text-sm font-medium">
        {summarize(view, cases.length, language)}
      </p>
      {view && (hasOutput || (view.kind === "run" && view.phase === "ended")) && (
        <div className="grid min-w-0 gap-2">
          <h3 className="text-sm font-semibold">Output</h3>
          {/* Focusable, so a long output can be scrolled from the keyboard. */}
          <pre tabIndex={0} aria-label="Output" className="max-h-64 overflow-auto rounded-md bg-muted p-3 font-mono text-sm break-words whitespace-pre-wrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {hasOutput
              ? view.output.map(({ stream, text }, index) => (
                  <span key={index} className={stream === "err" ? "text-destructive" : undefined}>
                    {text}
                  </span>
                ))
              : "Nothing printed."}
          </pre>
          {view.outputLimited && <p className="text-sm text-muted-foreground">There was more. Only the first {MAX_OUTPUT_LINES.toLocaleString("en-US")} lines are shown.</p>}
        </div>
      )}
      {view?.end?.status === "error" && <ErrorLine error={view.end.error} />}
      {cases.length > 0 && (
        <details open={!testsFolded} className="min-w-0">
          <summary className="cursor-pointer text-sm font-semibold">
            Tests{testsFolded && <span className="font-normal text-muted-foreground"> (ask first, then look)</span>}
          </summary>
          <ul className="mt-3 grid gap-2">
            {cases.map((test, index) => (
              <TestRow key={test.name} test={test} tests={tests!} language={language} result={resultFor(index)} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
