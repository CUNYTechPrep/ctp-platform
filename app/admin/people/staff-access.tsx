"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { accessProblem, NEEDS_SOMEONE_ELSE, sameAccess } from "@/lib/admin/staff-access";
import type { StaffAccess, Who } from "@/lib/permissions";

import { saveStaffAccess } from "./save-staff-access";
import { StaffAccessFields } from "./staff-access-fields";

/** Ticks someone's staff roles, and single permissions on top. The server checks all of it again. */
export function StaffAccessButton({ person, actor, isSelf }: { person: { id: string; name: string } & StaffAccess; actor: Who; isSelf: boolean }) {
  const { id, name } = person;
  const from: StaffAccess = { staffRoles: person.staffRoles, extraPermissions: person.extraPermissions };
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState<StaffAccess>(from);
  const [busy, setBusy] = useState(false);

  // Whether there's another Admin is for the server to say.
  const problem = accessProblem({ actor, from, to, isSelf, otherAdmins: 1 });

  async function save() {
    setBusy(true);
    const close = await saveStaffAccess({ userId: id, from, to }, `Saved what ${name} can do`);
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
          Staff roles<span className="sr-only"> of {name}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Staff roles of {name}</DialogTitle>
          <DialogDescription>They add up. Only staff see them, and everyone else sees &ldquo;Staff&rdquo;.</DialogDescription>
        </DialogHeader>
        <StaffAccessFields id={id} value={to} onChange={setTo} disabled={busy} canAdd={isSelf ? from : undefined} />
        {isSelf && <p className="text-sm text-muted-foreground">{NEEDS_SOMEONE_ELSE} You can take something away from yourself.</p>}
        <p role="status" className="text-sm text-destructive empty:hidden">
          {problem}
        </p>
        <DialogFooter>
          <Button disabled={busy || problem !== null || sameAccess(from, to)} onClick={() => void save()}>
            {busy ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
