"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { HelpIcon } from "@/components/ctp/help-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { QuizSection } from "@/lib/homework/quiz";

export type QuizPost = (path: string, body: object) => Promise<{ ok: boolean; message?: string } | null>;

const postJson: QuizPost = async (path, body) => {
  try {
    const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const said = (await response.json().catch(() => null)) as { message?: string } | null;
    return { ok: response.ok, message: said?.message };
  } catch {
    return null;
  }
};

const STATE = { waiting: "Not open", open: "Open", closed: "Closed" } as const;
const people = (count: number) => `${count} ${count === 1 ? "fellow" : "fellows"}`;

/** Opens and closes a quiz, one section at a time. Both ask first, because neither can be taken back. */
export function QuizControl({ itemId, versionId, title, sections, canOpen, post = postJson }: { itemId: string; versionId: string; title: string; sections: QuizSection[]; /** False on an older version than the one that's out. */ canOpen: boolean; post?: QuizPost }) {
  const [asking, setAsking] = useState<{ section: QuizSection; to: "open" | "close" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const router = useRouter();

  async function go() {
    const { section, to } = asking!;
    setBusy(true);
    setProblem(null);
    const answer = to === "open" ? await post(`/api/admin/homework/versions/${encodeURIComponent(versionId)}/publish`, { sectionIds: [section.id] }) : await post(`/api/admin/homework/quizzes/${encodeURIComponent(itemId)}/close`, { sectionId: section.id });
    setBusy(false);
    // It may have worked even without an answer.
    router.refresh();
    if (answer?.ok) setAsking(null);
    else setProblem(answer ? (answer.message ?? "That didn't work. Try again in a moment.") : "The platform can't be reached right now. Try again in a moment.");
  }

  return (
    <section aria-labelledby="quiz-sections" className="mb-8 grid max-w-3xl gap-3">
      <div className="flex items-center gap-1">
        <h2 id="quiz-sections" className="font-heading text-xl font-semibold">
          Open and close the quiz
        </h2>
        <HelpIcon about="opening a quiz" />
      </div>
      <p className="text-sm text-muted-foreground">Fellows can&apos;t see a quiz until you open it for their section, not even its name.</p>
      <ul className="grid gap-2">
        {sections.map((section) => (
          <li key={section.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3">
            <span className="font-medium">{section.name}</span>
            <Badge variant={section.state === "open" ? "default" : "outline"}>{STATE[section.state]}</Badge>
            {section.state !== "waiting" && <span className="text-sm text-muted-foreground">{`${section.turnedIn} turned in${section.working > 0 ? `, ${section.working} still working` : ""}`}</span>}
            {section.state !== "closed" && (section.state === "open" || canOpen) && (
              <Button
                size="sm"
                variant={section.state === "open" ? "outline" : "default"}
                className="ml-auto"
                aria-label={`${section.state === "open" ? "Close" : "Open"} the quiz for ${section.name}`}
                onClick={() => {
                  setProblem(null);
                  setAsking({ section, to: section.state === "open" ? "close" : "open" });
                }}
              >
                {section.state === "open" ? "Close" : "Open"}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Dialog open={asking !== null} onOpenChange={(open) => !open && !busy && setAsking(null)}>
        {asking && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{asking.to === "open" ? `Open “${title}” for ${asking.section.name}?` : `Close “${title}” for ${asking.section.name}?`}</DialogTitle>
              <DialogDescription>
                {asking.to === "open"
                  ? "Its fellows see the quiz right away, and you can't take that back. It stays open until you close it."
                  : `Nobody there can change an answer after this, and it can't open again.${asking.section.working > 0 ? ` ${people(asking.section.working)} didn't turn it in yet. What they have saved gets turned in.` : ""}`}
              </DialogDescription>
            </DialogHeader>
            {problem && (
              <p role="alert" className="text-sm text-destructive">
                {problem}
              </p>
            )}
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setAsking(null)} disabled={busy}>
                Not yet
              </Button>
              <Button onClick={go} disabled={busy}>
                {asking.to === "open" ? (busy ? "Opening…" : "Open the quiz") : busy ? "Closing…" : "Close the quiz"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
