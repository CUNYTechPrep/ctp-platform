"use client";

import { useState } from "react";

import { CodeEditor } from "@/components/homework/code-editor";
import type { RunnerLanguage } from "@/lib/runner/protocol";
import { SAMPLE_STARTER } from "@/lib/runner/sample";

/** The code box on its own, with a made-up problem. Nothing typed here is saved. */
export function CodeEditorDemo() {
  const [language, setLanguage] = useState<RunnerLanguage>("typescript");
  return <CodeEditor initialDrafts={SAMPLE_STARTER} language={language} onLanguageChange={setLanguage} className="max-w-4xl" />;
}
