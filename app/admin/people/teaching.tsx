"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { signInNote } from "@/lib/admin/role-change";
import { NEEDS_SOMEONE_ELSE } from "@/lib/admin/staff-access";
import { teachingChanges, teachingProblem, withTeaching } from "@/lib/admin/teaching-change";
import { can, staffOf, type Who } from "@/lib/permissions";
import type { Role } from "@/lib/roles";
import { sameTeaching, type Teaching } from "@/lib/teaching";

import { saveTeaching } from "./save-teaching";
import { TeachingFields } from "./teaching-fields";

/** Ticks the tracks someone is an instructor or a TA of. The server checks all of it again. */
export function TeachingButton({ person, actor, isSelf }: { person: { id: string; name: string; email: string; roles: readonly Role[]; teaching: Teaching }; actor: Who; isSelf: boolean }) {
  const { id, name, email, roles, teaching: from } = person;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState<Teaching>(from);
  const [busy, setBusy] = useState(false);
  const problem = teachingProblem({ actor, from, to, isSelf });
  const note = signInNote(roles, withTeaching(roles, to), email);
  const loses = teachingChanges(from, to).some(({ added }) => !added);

  async function save() {
    toast.clearError();
    setBusy(true);
    const close = await saveTeaching({ userId: id, from, to }, `Saved what ${name} teaches`);
    setBusy(false);
    if (!close) return;
    setOpen(false);
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) setTo(from);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Teaching<span className="sr-only"> of {name}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>What {name} teaches</DialogTitle>
          <DialogDescription>This opens nothing until they have a place in a section of the track. It ends with the semester.</DialogDescription>
        </DialogHeader>
        <TeachingFields id={`teaching-${id}`} value={to} onChange={setTo} disabled={busy} mayChange={(track, role) => (isSelf ? from[role].includes(track) : can(actor, staffOf(track)))} />
        {loses && <p className="text-sm">Their places in sections stay, and don&apos;t count without this.</p>}
        {note && <p className="text-sm">{note}</p>}
        {isSelf && <p className="text-sm text-muted-foreground">{NEEDS_SOMEONE_ELSE} You can take something away from yourself.</p>}
        <p role="status" className="text-sm text-destructive empty:hidden">
          {problem}
        </p>
        <DialogFooter>
          <Button disabled={busy || problem !== null || sameTeaching(from, to)} onClick={() => void save()}>
            {busy ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
