"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { CodeRunner } from "@/components/homework/code-runner";
import { SaveNote } from "@/components/homework/save-note";
import { useDraft, type DraftOwner } from "@/components/homework/use-draft";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Send } from "@/lib/homework/draft-saver";
import type { Runner } from "@/lib/runner/client";
import type { RunnerLanguage, RunnerTests } from "@/lib/runner/protocol";

export type AnswerProps = DraftOwner & {
  updatedAt: string | null;
  /** "work" saves. "look" is for staff, who can try the code box. "closed" can't change anymore. */
  mode: "work" | "look" | "closed";
  code: { drafts: Record<RunnerLanguage, string>; tests: RunnerTests; language: RunnerLanguage; testsFolded: boolean } | null;
  body: string;
  maxLength: number;
  /** Stories pass their own. */
  send?: Send;
  makeRunner?: () => Runner;
};

/** Where a fellow answers: the code box, or a box to write in. It saves as they go. */
export function Answer({ itemId, versionId, userId, updatedAt, mode, code, body, maxLength, send, makeRunner }: AnswerProps) {
  const draft = useDraft({ itemId, versionId, userId, updatedAt, enabled: mode === "work", send });
  const router = useRouter();
  // The first save starts the work, and the badge above comes from the server.
  const started = useRef(updatedAt !== null);
  useEffect(() => {
    if (draft.state !== "saved" || started.current) return;
    started.current = true;
    router.refresh();
  }, [draft.state, router]);
  return (
    <div className="grid min-w-0 content-start gap-4">
      {code ? (
        <CodeRunner
          initialDrafts={code.drafts}
          initialLanguage={code.language}
          tests={code.tests}
          testsFolded={code.testsFolded}
          readOnly={mode === "closed"}
          label="Your code"
          makeRunner={makeRunner}
          onChange={(text, language) => draft.saver?.change({ language, code: { [language]: text } })}
          onLanguageChange={(language) => draft.saver?.change({ language })}
        />
      ) : (
        <div className="grid gap-2">
          <Label htmlFor="answer">Your answer</Label>
          <Textarea id="answer" rows={16} defaultValue={body} maxLength={maxLength} readOnly={mode === "closed"} onChange={(event) => draft.saver?.change({ body: event.target.value })} />
        </div>
      )}
      {mode === "work" && <SaveNote state={draft.state} />}
    </div>
  );
}
