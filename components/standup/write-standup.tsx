"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BOXES, isEmptyStandup, MAX_STANDUP, NO_STANDUP, type StandupChange, type StandupNote, type StandupText } from "@/lib/standup/notes";

/** The three boxes about one person. Emptying all of them takes the note away. */
export function WriteStandup({ teamId, week, member, about, saved, standIn }: { teamId: string; week: number; member: string; /** For whoever can't see whose boxes these are: a name, or "you". */ about: string; saved: StandupNote | null; standIn: boolean }) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState<StandupText>(() => (saved ? { did: saved.did, next: saved.next, inTheWay: saved.inTheWay } : NO_STANDUP));
  const [saving, setSaving] = useState(false);
  const same = BOXES.every((box) => text[box.id].trim() === (saved?.[box.id] ?? ""));

  async function save() {
    setSaving(true);
    const change: StandupChange = { teamId, week, member, ...text, seen: saved?.at ?? null, standIn };
    try {
      const response = await fetch("/api/me/standup", { method: "PUT", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(change) });
      if (response.ok) toast.success(isEmptyStandup(text) ? "The note is gone" : "Saved");
      else {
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
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-3 md:grid-cols-3">
        {BOXES.map((box) => (
          <div key={box.id} className="grid content-start gap-1.5">
            <Label htmlFor={`${id}-${box.id}`}>
              {box.name}
              <span className="sr-only"> about {about}</span>
            </Label>
            <Textarea id={`${id}-${box.id}`} rows={2} maxLength={MAX_STANDUP} value={text[box.id]} onChange={(event) => setText({ ...text, [box.id]: event.target.value })} />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button type="submit" size="sm" disabled={same || saving}>
          Save
          <span className="sr-only"> the note about {about}</span>
        </Button>
        {saved?.by && <p className="text-sm text-muted-foreground">{saved.by} wrote this</p>}
      </div>
    </form>
  );
}
