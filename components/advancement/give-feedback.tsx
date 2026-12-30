"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { PullCheckLine } from "@/components/advancement/pull-check";
import { FeedbackToRead } from "@/components/advancement/evidence";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import { MAX_AUDIT_NOTE } from "@/lib/admin/audit-note";
import { LEVELS, levelLabel, type Level } from "@/lib/badges/badges";
import type { PartFeedback } from "@/lib/badges/evidence";
import type { PullCheck } from "@/lib/github/pull-checks";
import type { Dimension } from "@/lib/homework/entry";

/** Accepting one part of an entry as evidence for a level, and a note about it. The fellow reads the note and sees that it's accepted, and not the level. */
export function GiveFeedback({ submissionId, who, part, about, empty, fromHomework = false, check, state: { words, feedback } }: { submissionId: string; /** The fellow. What a message says can still be there on the next fellow's page. */ who: string; part: Dimension; /** "Agents, Week 3", for a screen reader. */ about: string; /** Nothing is written there, so there's nothing to accept. */ empty: boolean; /** They came from the homework, as a TA or an instructor. */ fromHomework?: boolean; /** About the pull request they linked. */ check?: PullCheck; state: PartFeedback }) {
  const router = useRouter();
  const id = useId();
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const accepted = feedback?.accepted ?? false;
  const level = feedback?.level ?? null;
  const has = feedback?.note ?? "";
  const writes = note !== null && note.trim() !== has;
  useAskBeforeLeaving(() => busy || writes, writes ? "Your note isn't saved, and leaving loses it. Leave anyway?" : "Not everything on this page is saved yet. Leave anyway?");
  const its = `${who}, ${about}`;

  async function save(change: { accepted: boolean; level: Level | null; note: string }, done: string) {
    setBusy(true);
    try {
      const [url, body] = fromHomework ? [`/api/homework/submissions/${encodeURIComponent(submissionId)}/feedback`, {}] : ["/api/admin/evidence", { submissionId }];
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ ...body, part, ...change, seen: { words, at: feedback?.at ?? null } }) });
      if (response.ok) toast.success(`${its}: ${done}`);
      else {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        toast.error(`${its}: nothing was changed`, { description: body?.message ?? "Try again in a moment." });
        // What they typed stays, and the page shows what's there now.
        if (response.status === 409) router.refresh();
        return;
      }
      setNote(null);
      router.refresh();
    } catch {
      toast.error(`${its}: we couldn't tell if that was saved`, { description: "Check your connection, then reload the page." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="group" aria-label={`Feedback on ${about}`} className="grid gap-2">
      <PullCheckLine check={check} />
      <FeedbackToRead feedback={feedback} by="They read" />
      {note === null ? (
        <div className="flex flex-wrap items-center gap-2">
          {!empty && (
            <>
              <span id={`${id}-level`} className="text-sm text-muted-foreground">
                {!accepted ? "Accept as" : level ? "It shows" : "Which level does it show?"}
              </span>
              <span role="group" aria-labelledby={`${id}-level`} className="flex flex-wrap gap-2">
                {LEVELS.map((one) => (
                  <Button key={one} type="button" size="sm" variant={one === level ? "default" : "outline"} aria-pressed={one === level} disabled={busy} onClick={() => one !== level && void save({ accepted: true, level: one, note: has }, `accepted as ${levelLabel(one)}`)}>
                    {levelLabel(one)}
                  </Button>
                ))}
              </span>
              {accepted && (
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void save({ accepted: false, level: null, note: has }, "not accepted anymore")}>
                  Take back
                </Button>
              )}
            </>
          )}
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setNote(has)}>
            {has ? "Change the note" : "Write a note"}
          </Button>
        </div>
      ) : (
        <form
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save({ accepted, level, note }, "your note is saved");
          }}
        >
          <Label htmlFor={id}>A note for them</Label>
          <Textarea id={id} rows={2} autoFocus maxLength={MAX_AUDIT_NOTE} value={note} disabled={busy} aria-describedby={`${id}-about`} onChange={(event) => setNote(event.target.value)} />
          <p id={`${id}-about`} className="text-sm text-muted-foreground">
            They read this on their advancement page, and so does everyone else who gives them feedback.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={busy || note.trim() === has}>
              Save
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setNote(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
