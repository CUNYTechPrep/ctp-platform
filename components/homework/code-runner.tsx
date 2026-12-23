"use client";

import { FlaskConical, Play, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { CodeEditor, type CodeDrafts } from "@/components/homework/code-editor";
import { RunResults } from "@/components/homework/run-results";
import { Button } from "@/components/ui/button";
import type { TestsRun } from "@/lib/homework/interview-state";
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
  readOnly?: boolean;
  label?: string;
  onChange?: (code: string, language: RunnerLanguage) => void;
  onLanguageChange?: (language: RunnerLanguage) => void;
  /** How the tests went for the code in the box now, or null when they haven't run on it. */
  onTests?: (run: TestsRun | null) => void;
  /** Stories pass a made-up runner, because Storybook has no /runner/frame. */
  makeRunner?: () => Runner;
  className?: string;
};

/** A code box with Run and Run tests. The code runs in this browser, and nothing is sent to the platform. */
export function CodeRunner({ initialDrafts, initialLanguage = "typescript", tests, testsFolded, readOnly, label, onChange, onLanguageChange, onTests, makeRunner, className }: CodeRunnerProps) {
  const [language, setLanguage] = useState(initialLanguage);
  const drafts = useRef<CodeDrafts>({ ...initialDrafts });
  const { view, busy, run, stop, clear, warm } = useRunner(makeRunner);

  // Python takes a few seconds to load, so start as soon as someone picks it.
  useEffect(() => {
    if (language === "python") warm("python");
  }, [language, warm]);

  const tested = useRef<string | null>(null);
  const tellTests = useRef(onTests);
  useEffect(() => {
    tellTests.current = onTests;
  });
  useEffect(() => {
    const over = view?.kind === "tests" && (view.end?.status === "finished" || view.end?.status === "error" || view.end?.status === "timeout");
    // They may have typed on while the tests ran.
    if (!tests || !view || !over || tested.current !== drafts.current[language]) return;
    tellTests.current?.({ passed: view.tests.filter((result) => result?.status === "passed").length, total: tests.tests.length });
  }, [view, tests, language]);

  const start = (withTests: boolean) => {
    tested.current = withTests ? drafts.current[language] : null;
    run({ language, code: drafts.current[language], tests: withTests ? tests : undefined });
  };

  return (
    <div className={cn("grid min-w-0 gap-4", className)}>
      <CodeEditor
        initialDrafts={initialDrafts}
        language={language}
        readOnly={readOnly}
        label={label}
        onChange={(code, changedLanguage) => {
          drafts.current[changedLanguage] = code;
          onChange?.(code, changedLanguage);
          onTests?.(null);
        }}
        onLanguageChange={(next) => {
          if (next === language) return;
          stop();
          clear();
          setLanguage(next);
          onLanguageChange?.(next);
          onTests?.(null);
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
      <RunResults view={view} tests={tests} language={language} testsFolded={testsFolded} />
    </div>
  );
}
