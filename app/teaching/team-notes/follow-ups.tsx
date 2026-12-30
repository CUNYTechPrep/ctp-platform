"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/sonner";
import type { TeamNote } from "@/lib/team-notes/notes";

import { sendNote } from "./send";

/** What someone wanted to look at again. It stays on top of the team's next notes until anyone ticks it off. */
export function FollowUps({ team, followUps }: { team: string; followUps: TeamNote[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  if (followUps.length === 0) return null;

  async function tick(note: TeamNote, done: boolean) {
    const { id, at } = note;
    setBusy(id);
    const answer = await sendNote("PATCH", { id, done, seen: at });
    setBusy(null);
    if (!answer.ok) toast.error("That didn't change", { description: answer.message });
    else if (done) toast.success("Followed up", { action: { label: "Undo", onClick: () => void tick(note, false) } });
    // Offline or signed out there's nothing newer to show, and asking for it would replace the page.
    if (answer.ok || answer.status === 404 || answer.status === 409) router.refresh();
  }
  return (
    <section aria-label={`To follow up with ${team}`} className="grid gap-2 rounded-lg border border-border bg-muted p-3">
      <h3 className="font-medium">To follow up</h3>
      <ul className="grid gap-2">
        {followUps.map((note) => { const { id, week, followUp, by, mine } = note; return (
          <li key={id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 break-words">
              {followUp} <span className="text-sm text-muted-foreground">{mine ? "You" : (by ?? "Someone who isn't here anymore")}, Week {week}</span>
            </span>
            <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => void tick(note, true)}>{busy === id ? "Saving…" : "Done"}<span className="sr-only">: {followUp}</span></Button>
          </li>
        ); })}
      </ul>
    </section>
  );
}
