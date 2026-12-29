"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "@/components/ui/sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_PROMOTION_NOTE, type NoteToWrite, type PromotionNote } from "@/lib/badges/promotion-note";
import { weeksInWords } from "@/lib/team-badges/board";

/** The note after the last sprint. It starts from what was accepted, and the fellow sees nothing until someone sends it. */
export function WriteNote({ userId, name, write: { semesterId, sprint, weeks, draft, level, levelAt }, sent }: { userId: string; name: string; write: NoteToWrite; sent: PromotionNote | null }) {
  const router = useRouter();
  const id = useId();
  // Null until someone types, so the first version goes along with what's accepted above. `level` is what it was then.
  const [edit, setEdit] = useState<{ text: string; level: string } | null>(null);
  const typed = edit?.text ?? null;
  const [busy, setBusy] = useState(false);
  const text = typed ?? sent?.text ?? draft;
  const moved = (edit !== null && edit.level !== level) || (sent !== null && levelAt !== null && levelAt > sent.sentAt);

  async function save(next: string, done: string) {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/promotion-notes", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ userId, semesterId, sprint, text: next, seen: sent?.sentAt ?? null }) });
      if (response.ok) {
        toast.success(done);
        setEdit(null);
        router.refresh();
        return;
      }
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      toast.error("Nothing was sent", { description: body?.message ?? "Try again in a moment." });
      if (response.status === 409) router.refresh();
    } catch {
      toast.error("We couldn't tell if that was sent", { description: "Check your connection, then reload the page." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void save(text.trim(), sent ? `${name} sees the change` : `It's on ${name}'s advancement page`);
      }}
    >
      <Label htmlFor={id}>
        After Sprint {sprint}, {weeksInWords(weeks)}
      </Label>
      <Textarea id={id} rows={9} maxLength={MAX_PROMOTION_NOTE} value={text} disabled={busy} aria-describedby={`${id}-about`} onChange={(event) => setEdit({ text: event.target.value, level: edit?.level ?? level })} />
      {/* The box can still name the level from before. */}
      <p role="status" className="font-medium">
        {moved && `${name} is at ${level} now. That changed after this note was ${edit && !sent ? "started" : "written"}, so check what it says.`}
      </p>
      <p id={`${id}-about`} className="text-sm text-muted-foreground">
        {sent ? `${name} has this on their page.` : `${name} sees nothing until you send it. It starts from the check marks and notes, so read it and change it.`} No email goes out.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy || text.trim() === "" || text.trim() === sent?.text}>
          {sent ? "Send the change" : "Send to their page"}
        </Button>
        {typed !== null && (
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setEdit(null)}>
            Start over
          </Button>
        )}
        {sent && (
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void save("", `It isn't on ${name}'s page anymore`)}>
            Take it back
          </Button>
        )}
      </div>
    </form>
  );
}
