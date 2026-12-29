"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import { BOXES, isEmptyStandup, MAX_STANDUP, NO_STANDUP, wroteInWords, type StandupChange, type StandupNote, type StandupText } from "@/lib/standup/notes";

/** The three boxes about one person. Emptying all of them takes the note away. */
export function WriteStandup({ teamId, week, member, about, saved, standIn }: { teamId: string; week: number; member: string; /** For whoever can't see whose boxes these are: a name, or "you". */ about: string; saved: StandupNote | null; standIn: boolean }) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState<StandupText>(() => (saved ? { did: saved.did, next: saved.next, inTheWay: saved.inTheWay } : NO_STANDUP));
  const [saving, setSaving] = useState(false);
  // What was just saved, until the page has it.
  const [kept, setKept] = useState<StandupText | null>(null);
  const there = kept ?? saved ?? NO_STANDUP;
  const same = BOXES.every((box) => text[box.id].trim() === there[box.id].trim());
  const goes = !same && isEmptyStandup(text);

  /** Taking a note away has an Undo, that puts the same words back. */
  async function save(words: StandupText, seen: string | null) {
    setSaving(true);
    const change: StandupChange = { teamId, week, member, did: words.did, next: words.next, inTheWay: words.inTheWay, seen, standIn };
    try {
      const response = await fetch("/api/me/standup", { method: "PUT", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(change) });
      if (response.ok) {
        setKept(words);
        setText(words);
        if (isEmptyStandup(words) && saved) toast.success("The note is gone", { action: { label: "Undo", onClick: () => void save(saved, null) } });
        else toast.success("Saved");
      } else {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        toast.error("Nothing was saved", { description: body?.message ?? "Try again in a moment." });
      }
      router.refresh();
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
        void save(text, saved?.at ?? null);
      }}
    >
      <div className="grid gap-3 md:grid-cols-3">
        {BOXES.map((box) => (
          <div key={box.id} className="grid content-start gap-1.5">
            <Label htmlFor={`${id}-${box.id}`}>
              {box.name}
              <span className="sr-only"> about {about}</span>
            </Label>
            <Textarea id={`${id}-${box.id}`} rows={2} maxLength={MAX_STANDUP} value={text[box.id]} readOnly={saving} onChange={(event) => setText({ ...text, [box.id]: event.target.value })} />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button type="submit" size="sm" disabled={same || saving}>
          Save
          <span className="sr-only"> the note about {about}</span>
        </Button>
        {goes ? <p className="text-sm">Saving empty boxes takes the note away. You can undo that right after.</p> : saved?.by && <p className="text-sm text-muted-foreground">{wroteInWords(saved.by, saved.at)}</p>}
      </div>
    </form>
  );
}
