"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { PullCheckLine } from "@/components/advancement/pull-check";
import { FeedbackToRead } from "@/components/advancement/evidence";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import { MAX_AUDIT_NOTE } from "@/lib/admin/audit-note";
import { levelLabel, type Level } from "@/lib/badges/badges";
import type { FeedbackChange, PartFeedback } from "@/lib/badges/evidence";
import type { PullCheck } from "@/lib/github/pull-checks";
import type { Dimension } from "@/lib/homework/entry";

/** The part that was answered last. After an answer, a part that changed is somewhere else on the page. */
let answered: { part: string; until: number } | null = null;

/** Accepting one part of an entry as evidence for their next level, or saying that it doesn't count yet and what's missing. The fellow reads all of it. */
export function GiveFeedback({ submissionId, who, part, about, empty, goesFor, fromHomework = false, check, before, state: { words, feedback } }: { submissionId: string; /** The fellow. What a message says can still be there on the next fellow's page. */ who: string; part: Dimension; /** "Agents, Week 3", for a screen reader. */ about: string; /** Nothing is written there, so there's nothing to accept. */ empty: boolean; /** The level that their claims are for: the next one, or FE4 at the end. */ goesFor: Level; /** They came from the homework, as a TA or an instructor. */ fromHomework?: boolean; /** About the pull request they linked. */ check?: PullCheck; /** They changed the part after its last answer: what it said then, over a box for the next one. */ before?: ReactNode; state: PartFeedback }) {
  const router = useRouter();
  const id = useId();
  const [note, setNote] = useState<string | null>(null);
  /** The note they're writing says that it doesn't count yet. */
  const [refuses, setRefuses] = useState(false);
  const [busy, setBusy] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  /** The button they pressed goes away or can't be pressed for a moment, so the keyboard stays at this part. */
  const stay = useRef(false);
  const isNew = useRef(true);
  const here = `${submissionId}/${part}`;
  useEffect(() => {
    // The one they pressed can go away, because its part moves to the rest of the entry. Then the one there takes over.
    const takesOver = isNew.current && answered?.part === here && Date.now() < answered.until;
    isNew.current = false;
    if (takesOver) answered = null;
    if (busy || !(stay.current || takesOver)) return;
    stay.current = false;
    if (document.activeElement === document.body) group.current?.focus();
  });
  const accepted = feedback?.accepted ?? false;
  // What was accepted before there were levels doesn't count for one until someone accepts it again.
  const counts = accepted && feedback!.level !== null;
  const changed = feedback?.changed ?? false;
  const notYet = (feedback?.notYet ?? false) && !changed;
  // A note goes with what the part said then, so a new answer starts without the old one.
  const has = changed ? "" : (feedback?.note ?? "");
  const writes = note !== null && note.trim() !== (refuses ? "" : has);
  useAskBeforeLeaving(() => busy || writes, writes ? "Your note isn't saved, and leaving loses it. Leave anyway?" : "Not everything on this page is saved yet. Leave anyway?");
  const its = `${who}, ${about}`;

  async function save(change: Pick<FeedbackChange, "says" | "note">, done: string) {
    stay.current = true;
    setBusy(true);
    try {
      const [url, body] = fromHomework ? [`/api/homework/submissions/${encodeURIComponent(submissionId)}/feedback`, {}] : ["/api/admin/evidence", { submissionId }];
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ ...body, part, ...change, seen: { words, at: feedback?.at ?? null, goesFor } }) });
      if (response.ok) toast.success(`${its}: ${done}`);
      else {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        toast.error(`${its}: nothing was changed`, { description: body?.message ?? "Try again in a moment." });
        // What they typed stays, and the page shows what's there now.
        if (response.status === 409) router.refresh();
        return;
      }
      setNote(null);
      setRefuses(false);
      answered = { part: here, until: Date.now() + 15_000 };
      router.refresh();
    } catch {
      toast.error(`${its}: we couldn't tell if that was saved`, { description: "Check your connection, then reload the page." });
    } finally {
      setBusy(false);
    }
  }

  const accept = (withNote: string) => (
    <>
      <Button type="button" size="sm" disabled={busy} onClick={() => void save({ says: "accepted", note: withNote }, `accepted for ${levelLabel(goesFor)}`)}>
        Accept<span className="sr-only"> for {levelLabel(goesFor)}</span>
      </Button>
      <span aria-hidden="true" className="text-sm text-muted-foreground">
        for {levelLabel(goesFor)}
      </span>
    </>
  );

  return (
    <div ref={group} tabIndex={-1} role="group" aria-label={`Feedback on ${about}`} className="grid scroll-mt-24 gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <PullCheckLine check={check} />
      <FeedbackToRead feedback={changed && feedback ? { ...feedback, changed: false } : feedback} by="They read" />
      {changed && before}
      {/* The box for the next answer is there from the start, because that's what they came for. */}
      {changed ? (
        <div className="mt-2 grid gap-3 border-t border-border pt-4">
          <Label htmlFor={id}>A note for them</Label>
          <Textarea id={id} rows={2} maxLength={MAX_AUDIT_NOTE} value={note ?? ""} disabled={busy} aria-describedby={`${id}-about`} onChange={(event) => setNote(event.target.value)} />
          <p id={`${id}-about`} className="text-sm text-muted-foreground">
            They read this on their entry and their advancement page, and so does everyone else who gives them feedback. “Not yet” needs a note that says what&apos;s missing.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {!empty && accept(note ?? "")}
            <Button type="button" size="sm" variant="outline" disabled={busy || !note?.trim()} aria-describedby={`${id}-about`} onClick={() => void save({ says: "not-yet", note: note ?? "" }, "not accepted yet, and they can read why")}>
              Not yet
            </Button>
            {/* What's still open is accepted, or it isn't yet. A note alone would leave them guessing. */}
            {!feedback?.notYet && (
              <Button type="button" size="sm" variant="ghost" disabled={busy || !note?.trim()} onClick={() => void save({ says: "note", note: note ?? "" }, "your note is saved")}>
                Only save the note
              </Button>
            )}
          </div>
        </div>
      ) : note === null ? (
        <div className="flex flex-wrap items-center gap-2">
          {!empty && (
            <>
              {!counts && accept(accepted ? has : "")}
              {(accepted || notYet) && (
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void save({ says: "taken-back" }, accepted ? "not accepted anymore" : "your answer is taken back")}>
                  Take back
                </Button>
              )}
            </>
          )}
          {!notYet && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setRefuses(true);
                setNote("");
              }}
            >
              Not yet
            </Button>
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
            if (refuses) void save({ says: "not-yet", note }, "not accepted yet, and they can read why");
            else void save({ says: accepted ? "accepted" : notYet ? "not-yet" : note.trim() ? "note" : "taken-back", note }, "your note is saved");
          }}
        >
          <Label htmlFor={id}>{refuses ? "What's missing" : "A note for them"}</Label>
          <Textarea id={id} rows={2} autoFocus maxLength={MAX_AUDIT_NOTE} value={note} disabled={busy} aria-describedby={`${id}-about`} onChange={(event) => setNote(event.target.value)} />
          <p id={`${id}-about`} className="text-sm text-muted-foreground">
            They read this on their advancement page, and so does everyone else who gives them feedback.{(refuses || notYet) && " “Not yet” needs a note, so they know what to change."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={busy || !writes || (notYet && !note.trim())}>
              {refuses ? "Say not yet" : "Save"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setNote(null);
                setRefuses(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
