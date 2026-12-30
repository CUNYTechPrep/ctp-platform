"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { WhyBox } from "@/components/ctp/why-box";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { saysWhy } from "@/lib/admin/audit-note";
import { accessChange, accessProblem, NEEDS_SOMEONE_ELSE, sameAccess } from "@/lib/admin/staff-access";
import type { StaffAccess, Who } from "@/lib/permissions";

import { saveStaffAccess } from "./save-staff-access";
import { StaffAccessFields } from "./staff-access-fields";

/** Ticks someone's staff roles, and single permissions on top. Then it says what changes and asks why. The server checks all of it again. */
export function StaffAccessButton({ person, actor, isSelf }: { person: { id: string; name: string } & StaffAccess; actor: Who; isSelf: boolean }) {
  const { id, name } = person;
  const from: StaffAccess = { staffRoles: person.staffRoles, extraPermissions: person.extraPermissions };
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState<StaffAccess>(from);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [why, setWhy] = useState("");

  // Whether there's another Admin is for the server to say.
  const problem = accessProblem({ actor, from, to, isSelf, otherAdmins: 1 });

  const { gives, takes } = accessChange(from, to);

  async function save() {
    toast.clearError();
    setBusy(true);
    const close = await saveStaffAccess({ userId: id, from, to, note: why }, `Saved what ${name} can do`);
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
        if (next) {
          setTo(from);
          setAsking(false);
          setWhy("");
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Staff roles<span className="sr-only"> of {name}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        {asking ? (
          <>
            <DialogHeader>
              <DialogTitle>Change what {name} can do?</DialogTitle>
              <DialogDescription>It counts from the next page they open.</DialogDescription>
            </DialogHeader>
            {([["They get", gives], ["This goes away", takes]] as const).map(
              ([title, items]) =>
                items.length > 0 && (
                  <div key={title} className="text-sm">
                    <p className="font-medium">{title}</p>
                    <ul className="list-disc pl-5">
                      {items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ),
            )}
            <WhyBox value={why} onChange={setWhy} needed disabled={busy} autoFocus />
            <DialogFooter className="gap-2">
              <Button variant="ghost" onClick={() => setAsking(false)} disabled={busy}>
                Go back
              </Button>
              <Button variant={takes.length > 0 ? "destructive" : "default"} onClick={() => void save()} disabled={busy || !saysWhy(why)}>
                {busy ? "Saving..." : "Save"}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Staff roles of {name}</DialogTitle>
              <DialogDescription>They add up. Only staff see them, and everyone else sees &ldquo;Staff&rdquo;.</DialogDescription>
            </DialogHeader>
            <StaffAccessFields id={id} value={to} onChange={setTo} disabled={false} canAdd={isSelf ? from : undefined} />
            {isSelf && <p className="text-sm text-muted-foreground">{NEEDS_SOMEONE_ELSE} You can take something away from yourself.</p>}
            <p role="status" className="text-sm text-destructive empty:hidden">
              {problem}
            </p>
            <DialogFooter>
              <Button disabled={problem !== null || sameAccess(from, to)} onClick={() => setAsking(true)}>
                Continue
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
