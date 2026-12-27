"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import type { CohortPage, NotFinishing } from "@/lib/cohorts/service";

import { sendCohortChange } from "../send";

const WHY: Record<Exclude<NotFinishing, "alum">, string> = { dropped: "They were dropped", "other-cohort": "They're a fellow in another cohort now", "admins-only": "Only an Admin can change their account" };

/** Makes the fellows alumni. Staff look over the list first, and can leave people out. */
export function FinishCohort({ cohort: { id, name, endsOn, canFinish, members } }: { cohort: Pick<CohortPage, "id" | "name" | "endsOn" | "canFinish" | "members"> }) {
  const router = useRouter();
  const field = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const ready = members.filter(({ notFinishing }) => notFinishing === null);
  const staying = members.flatMap(({ notFinishing, ...member }) => (notFinishing === null || notFinishing === "alum" ? [] : [{ ...member, why: WHY[notFinishing] }]));
  const picked = ready.filter((member) => !left.has(member.id));
  const count = `${picked.length} ${picked.length === 1 ? "fellow" : "fellows"}`;

  if (!canFinish) return <p className="text-muted-foreground">{endsOn ? "You can do this from the last day on." : "Set the last day first, under Edit."}</p>;
  if (ready.length === 0) return <p className="text-muted-foreground">{staying.length > 0 ? `Nobody can become an alum here right now. ${[...new Set(staying.map(({ why }) => why))].join(". ")}.` : "It has no fellows who could become alumni."}</p>;

  async function finish() {
    setBusy(true);
    const sent = await sendCohortChange("/finish", { cohortId: id, userIds: picked.map((member) => member.id) }, `${count} of ${name} ${picked.length === 1 ? "is an alum" : "are alumni"} now`);
    setBusy(false);
    if (sent.ok) setOpen(false);
    if (sent.ok || sent.stale) router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) setLeft(new Set());
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button className="justify-self-start">Make its fellows alumni</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Make the fellows of {name} alumni?</DialogTitle>
          <DialogDescription>Take away the tick for anyone who should stay a fellow.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 text-sm">
          <ul className="list-disc pl-5">
            <li>They keep their account, profile and badges. They can also sign in with an email link from now on.</li>
            <li>They can&apos;t open homework anymore, unless they&apos;re a TA in a cohort that&apos;s going on.</li>
            <li>Their router keys keep working. Turn them off on the Keys page if they shouldn&apos;t.</li>
          </ul>
          <ul aria-label="Fellows" className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {ready.map((member) => (
              <li key={member.id} className="flex items-center gap-3 px-3 py-2">
                <Checkbox
                  id={`${field}-${member.id}`}
                  checked={!left.has(member.id)}
                  disabled={busy}
                  onCheckedChange={(on) =>
                    setLeft((now) => {
                      const next = new Set(now);
                      if (on === true) next.delete(member.id);
                      else next.add(member.id);
                      return next;
                    })
                  }
                />
                <Label htmlFor={`${field}-${member.id}`} className="min-w-0 font-normal break-words">{member.name}</Label>
              </li>
            ))}
          </ul>
          {staying.length > 0 && (
            <div>
              <p className="font-medium">These stay as they are</p>
              <ul className="list-disc pl-5">
                {staying.map((member) => (
                  <li key={member.id}>{member.name}: {member.why}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          <Button onClick={() => void finish()} disabled={busy || picked.length === 0}>{busy ? "Saving..." : `Make ${count} alumni`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
