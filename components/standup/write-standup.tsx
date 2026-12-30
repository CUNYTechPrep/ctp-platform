"use client";

import { useId } from "react";

import { StandupToRead } from "@/components/standup/standup-to-read";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BOXES, isEmptyStandup, MAX_STANDUP, NO_STANDUP, wroteInWords, type StandupNote, type StandupText } from "@/lib/standup/notes";

/** What someone typed about one person, and when the note was written that it started from. */
export type StandupDraft = { text: StandupText; seen: string | null; problem?: string; /** It's saved, and the page doesn't have it yet. */ saved?: true; /** They typed on after that. This is what was saved. */ kept?: StandupText; /** Undo couldn't put it back. When the note was written that's gone, which the page can still have. */ gone?: string };

export const textOf = (note: StandupNote | null): StandupText => (note ? { did: note.did, next: note.next, inTheWay: note.inTheWay } : NO_STANDUP);
export const sameText = (a: StandupText, b: StandupText) => BOXES.every(({ id }) => a[id].trim() === b[id].trim());

type WriteStandupProps = { /** For whoever can't see whose boxes these are: a name, or "you". */ about: string; saved: StandupNote | null; draft: StandupDraft | null; disabled: boolean; onChange: (draft: StandupDraft | null) => void };

/** The three boxes about one person. Emptying all of them takes the note away. The page saves everyone's together. */
export function WriteStandup({ about, saved, draft, disabled, onChange }: WriteStandupProps) {
  const id = useId();
  const text = draft?.text ?? textOf(saved);
  const goes = saved !== null && draft !== null && !draft.saved && isEmptyStandup(text);
  const newer = draft !== null && draft.seen !== (saved?.at ?? null);
  return (
    <div role="group" aria-label={`Standup note about ${about}`} className="grid gap-3">
      <div className="grid gap-3 md:grid-cols-3">
        {BOXES.map((box) => (
          <div key={box.id} className="grid content-start gap-1.5">
            <Label htmlFor={`${id}-${box.id}`}>
              {box.name}
              <span className="sr-only"> about {about}</span>
            </Label>
            <Textarea id={`${id}-${box.id}`} rows={2} maxLength={MAX_STANDUP} value={text[box.id]} readOnly={disabled} onChange={(event) => onChange({ seen: saved?.at ?? null, ...draft, problem: undefined, saved: undefined, kept: draft?.saved ? draft.text : draft?.kept, text: { ...text, [box.id]: event.target.value } })} />
          </div>
        ))}
      </div>
      {draft?.problem && !newer && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {draft.problem}
        </p>
      )}
      {newer ? (
        <div className="grid gap-2 rounded-md border border-border bg-muted p-3">
          <p role="alert" className="text-sm font-medium">
            {about === "you" ? `You changed this in another tab or on another device.${saved ? " It says now:" : ""}` : saved ? `${saved.by ?? "Someone"} changed this note while you were typing. It says now:` : "Someone took this note away while you were typing."}
          </p>
          {saved && <StandupToRead standup={{ note: saved, own: null }} name={about === "you" ? null : about} />}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => onChange({ text, seen: saved?.at ?? null })}>
              Keep what I typed<span className="sr-only"> about {about}</span>
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => onChange(null)}>
              {saved ? "Use the new one" : "Drop what I typed"}
              <span className="sr-only"> about {about}</span>
            </Button>
          </div>
        </div>
      ) : goes ? (
        <p className="text-sm">Saving empty boxes takes the note away. You can undo that right after.</p>
      ) : (
        saved?.by && <p className="text-sm text-muted-foreground">{wroteInWords(saved.by, saved.at)}</p>
      )}
    </div>
  );
}
