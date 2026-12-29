"use client";

import { FlaskConical, Play, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { CodeEditor, type CodeDrafts } from "@/components/homework/code-editor";
import { RunResults } from "@/components/homework/run-results";
import { Button } from "@/components/ui/button";
import { markCode, outcomesOf, type TestRun } from "@/lib/homework/test-run";
import type { Runner } from "@/lib/runner/client";
import type { RunnerLanguage, RunnerTests } from "@/lib/runner/protocol";
import { useRunner } from "@/lib/runner/use-runner";
import { cn } from "@/lib/utils";

export type CodeRunnerProps = {
  /** The text each language starts with: the partial solution, or a saved draft. */
  initialDrafts: CodeDrafts;
  initialLanguage?: RunnerLanguage;
  tests?: RunnerTests;
  testsFolded?: boolean;
  languages?: readonly RunnerLanguage[];
  readOnly?: boolean;
  label?: string;
  /** For a page with more than one code box. */
  resultsLabel?: string;
  onChange?: (code: string, language: RunnerLanguage) => void;
  onLanguageChange?: (language: RunnerLanguage) => void;
  /** How the tests went, once they're over. Null when they start again. */
  onTests?: (run: Pick<TestRun, "codeMark" | "outcomes"> | null) => void;
  /** Stories pass a made-up runner, because Storybook has no /runner/frame. */
  makeRunner?: () => Runner;
  className?: string;
};

/** A code box with Run and Run tests. The code runs in this browser, and nothing is sent to the platform. */
export function CodeRunner({ initialDrafts, initialLanguage = "typescript", tests, testsFolded, languages, readOnly, label, resultsLabel, onChange, onLanguageChange, onTests, makeRunner, className }: CodeRunnerProps) {
  const [language, setLanguage] = useState(initialLanguage);
  const drafts = useRef<CodeDrafts>({ ...initialDrafts });
  const { view, busy, run, stop, clear, warm } = useRunner(makeRunner);
  /** Which code the tests ran on. They can type on meanwhile. */
  const tested = useRef("");
  const tellTests = useRef(onTests);
  useEffect(() => {
    tellTests.current = onTests;
  });
  const count = tests?.tests.length ?? 0;
  useEffect(() => {
    if (view?.kind !== "tests") return;
    const outcomes = outcomesOf(view, count);
    tellTests.current?.(outcomes && { codeMark: tested.current, outcomes });
  }, [view, count]);

  // Python takes a few seconds to load, so start as soon as someone picks it.
  useEffect(() => {
    if (language === "python") warm("python");
  }, [language, warm]);

  const start = (withTests: boolean) => {
    if (withTests) tested.current = markCode(language, drafts.current[language]);
    run({ language, code: drafts.current[language], tests: withTests ? tests : undefined });
  };

  return (
    <div className={cn("grid min-w-0 gap-4", className)}>
      <CodeEditor
        initialDrafts={initialDrafts}
        language={language}
        languages={languages}
        readOnly={readOnly}
        label={label}
        onChange={(code, changedLanguage) => {
          drafts.current[changedLanguage] = code;
          onChange?.(code, changedLanguage);
        }}
        onLanguageChange={(next) => {
          if (next === language) return;
          stop();
          clear();
          setLanguage(next);
          onLanguageChange?.(next);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => start(false)} disabled={busy}>
          <Play aria-hidden="true" /> Run
        </Button>
        {tests && (
          <Button variant="outline" onClick={() => start(true)} disabled={busy}>
            <FlaskConical aria-hidden="true" /> Run tests
          </Button>
        )}
        {busy && (
          <Button variant="ghost" onClick={stop}>
            <Square aria-hidden="true" /> Stop
          </Button>
        )}
      </div>
      <RunResults view={view} tests={tests} language={language} testsFolded={testsFolded} label={resultsLabel} />
    </div>
  );
}
