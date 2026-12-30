"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import type { Teacher } from "@/lib/admin/teaching";
import { TRACK_LABELS, type TrackName } from "@/lib/permissions";
import { ROLE_LABELS } from "@/lib/roles";
import type { TeachingRole } from "@/lib/teaching";

import { saveTeaching } from "../../people/save-teaching";

/** Gives someone the role that their place in a section needs, or takes one away. */
export function ChangeTeacher({ track, role, person, add = false }: { track: TrackName; role: TeachingRole; person: Teacher; add?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const as = `${TRACK_LABELS[track].toLowerCase()} ${role === "TA" ? "TA" : ROLE_LABELS[role].toLowerCase()}`;
  const { teaching } = person;

  async function save() {
    toast.clearError();
    setBusy(true);
    const tracks = add ? [...teaching[role], track] : teaching[role].filter((each) => each !== track);
    const done = await saveTeaching({ userId: person.id, from: teaching, to: { ...teaching, [role]: tracks } }, add ? `${person.name} is ${as} now` : `${person.name} isn't ${as} anymore`);
    setBusy(false);
    if (!done) return;
    setOpen(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">{add ? `Make ${ROLE_LABELS[role]}` : "Remove"}<span className="sr-only">{add ? `: ${person.name}` : ` ${person.name}`}</span></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{add ? `Make ${person.name} ${as}?` : `${person.name} isn't ${as} anymore?`}</DialogTitle>
          <DialogDescription>{add ? `Their place in ${person.sections.join(" and ")} counts from then on.` : "They can't open the homework of this track anymore. Their places in its sections stay, and count again if they get this back."}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>{add ? "Cancel" : "Keep"}</Button>
          <Button variant={add ? "default" : "destructive"} onClick={() => void save()} disabled={busy}>{busy ? "Saving..." : add ? `Make ${ROLE_LABELS[role]}` : "Remove"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
