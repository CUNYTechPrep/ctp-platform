"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import { BOXES, isEmptyStandup, MAX_STANDUP, NO_STANDUP, wroteInWords, type StandupChange, type StandupNote, type StandupText } from "@/lib/standup/notes";

const wordsOf = (note: StandupText | null): StandupText => (note ? { did: note.did, next: note.next, inTheWay: note.inTheWay } : NO_STANDUP);
const sameWords = (one: StandupText, other: StandupText) => BOXES.every(({ id }) => one[id].trim() === other[id].trim());

/**
 * The three boxes about one person. Emptying all of them takes the note away. When a newer version comes in from someone else, the words
 * they typed here stay, and they pick one.
 */
export function WriteStandup({ teamId, week, member, about, saved, standIn, onType }: { teamId: string; week: number; member: string; /** For whoever can't see whose boxes these are: a name, or "you". */ about: string; saved: StandupNote | null; standIn: boolean; /** So whoever shows the boxes can keep them there. */ onType?: () => void }) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState<StandupText>(() => wordsOf(saved));
  // The version that the boxes started from. A save names it, so it never goes over one they haven't seen.
  const [base, setBase] = useState(saved);
  const [last, setLast] = useState(saved);
  // Goes up when the boxes move on to another version.
  const [turn, setTurn] = useState(0);
  // Undo is in a toast, and an answer can take a while, so either can come after the boxes moved on.
  const turnNow = useRef(turn);
  useEffect(() => {
    turnNow.current = turn;
  }, [turn]);
  const [saving, setSaving] = useState(false);
  // Until the page has what was saved, another save would name the version before it.
  const [loading, startLoading] = useTransition();
  // What was just saved, until the page has it. An answer that comes after the boxes moved on doesn't count.
  const [kept, setKept] = useState<{ words: StandupText; turn: number } | null>(null);
  const there = kept?.turn === turn ? kept.words : wordsOf(base);
  const same = sameWords(text, there);
  function moveOn() {
    setBase(saved);
    setTurn(turn + 1);
  }
  if (last?.at !== saved?.at) {
    setLast(saved);
    // It's what they just saved here, also when the page has it before the answer comes, or they typed nothing since the last one.
    if (same || sameWords(wordsOf(saved), there) || sameWords(wordsOf(saved), text)) {
      moveOn();
      if (same) setText(wordsOf(saved));
    }
  }
  const newer = last?.at === saved?.at && saved?.at !== base?.at;
  const goes = !same && isEmptyStandup(text);

  /** Taking a note away has an Undo, that puts the same words back. */
  async function save(words: StandupText, seen: string | null, undo = false) {
    setSaving(true);
    const started = turnNow.current;
    const change: StandupChange = { teamId, week, member, did: words.did, next: words.next, inTheWay: words.inTheWay, seen, standIn };
    try {
      const response = await fetch("/api/me/standup", { method: "PUT", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(change) });
      if (response.ok) {
        setKept({ words, turn: started });
        // Not before, because they can have typed something new since, and an Undo that isn't saved leaves that alone. So does one
        // whose answer comes when the boxes already have a newer version.
        if (undo && turnNow.current === started) setText(words);
        if (isEmptyStandup(words) && base) toast.success("The note is gone", { action: { label: "Undo", onClick: () => void save(wordsOf(base), null, true) } });
        else toast.success("Saved");
      } else {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        toast.error("Nothing was saved", { description: body?.message ?? "Try again in a moment." });
      }
      startLoading(() => router.refresh());
    } catch {
      toast.error("We couldn't tell if that was saved", { description: "Check your connection, then reload the page." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      aria-label={`Standup note about ${about}`}
      data-unsaved={same ? undefined : ""}
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void save(text, base?.at ?? null);
      }}
    >
      <div className="grid gap-3 md:grid-cols-3">
        {BOXES.map((box) => (
          <div key={box.id} className="grid content-start gap-1.5">
            <Label htmlFor={`${id}-${box.id}`}>
              {box.name}
              <span className="sr-only"> about {about}</span>
            </Label>
            <Textarea
              id={`${id}-${box.id}`}
              rows={2}
              maxLength={MAX_STANDUP}
              value={text[box.id]}
              readOnly={saving}
              onChange={(event) => {
                setText({ ...text, [box.id]: event.target.value });
                onType?.();
              }}
            />
          </div>
        ))}
      </div>
      {newer && (
        <div role="status" className="grid gap-2 rounded-lg border border-border bg-muted p-3 text-sm">
          <p>
            {about === "you" ? "You changed this in another tab or on another device" : saved ? `${saved.by ?? "Someone on the team"} changed this too` : "Someone on the team took this note away"}. What you typed is still here, and it isn&apos;t saved.
          </p>
          {saved && (
            <dl className="grid gap-1">
              {BOXES.filter((box) => saved[box.id]).map((box) => (
                <div key={box.id} className="grid gap-x-3 sm:grid-cols-[6rem_1fr]">
                  <dt className="font-medium">{box.name}</dt>
                  <dd className="min-w-0 wrap-anywhere whitespace-pre-wrap">{saved[box.id]}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={moveOn}
            >
              Keep what I typed
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={() => {
                moveOn();
                setText(wordsOf(saved));
              }}
            >
              Take the newest
            </Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button type="submit" size="sm" disabled={same || saving || loading || newer}>
          Save
          <span className="sr-only"> the note about {about}</span>
        </Button>
        {goes ? <p className="text-sm">Saving empty boxes takes the note away. You can undo that right after.</p> : saved?.by && <p className="text-sm text-muted-foreground">{wroteInWords(saved.by, saved.at)}</p>}
      </div>
    </form>
  );
}
