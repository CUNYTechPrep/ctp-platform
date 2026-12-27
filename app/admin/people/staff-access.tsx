"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { accessProblem, NEEDS_SOMEONE_ELSE, sameAccess } from "@/lib/admin/staff-access";
import { EXTRA_PERMISSIONS, PERMISSIONS, STAFF_ROLE_LABELS, STAFF_ROLE_PERMISSIONS, STAFF_ROLES, type Permission, type StaffAccess, type StaffRole, type Who } from "@/lib/permissions";

import { saveStaffAccess } from "./save-staff-access";

const ABOUT: Record<StaffRole, string> = {
  ADMIN: "Staff roles, router limits, accounts and the audit log. Not the fellows of a track.",
  WEB_DEV: "Badges and router keys of web dev fellows.",
  DATA_SCIENCE: "Badges and router keys of data science fellows.",
  PROGRAM: "Mentors, alumni and partners.",
  COHORT_MANAGER: "Inviting and adding fellows.",
};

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
  const fromRoles = new Set(to.staffRoles.flatMap((role) => STAFF_ROLE_PERMISSIONS[role]));
  const toggle = <T,>(list: readonly T[], item: T, on: boolean) => (on ? [...list, item] : list.filter((each) => each !== item));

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
        <ul className="flex flex-col gap-3">
          {STAFF_ROLES.map((role) => (
            <li key={role} className="flex items-start gap-3">
              <Checkbox
                id={`staff-${id}-${role}`}
                aria-describedby={`staff-${id}-${role}-about`}
                checked={to.staffRoles.includes(role)}
                disabled={busy || (isSelf && !from.staffRoles.includes(role))}
                onCheckedChange={(checked) => setTo((now) => ({ ...now, staffRoles: toggle(now.staffRoles, role, checked === true) }))}
              />
              <div>
                <Label htmlFor={`staff-${id}-${role}`}>{STAFF_ROLE_LABELS[role]}</Label>
                <p id={`staff-${id}-${role}-about`} className="text-sm text-muted-foreground">{ABOUT[role]}</p>
              </div>
            </li>
          ))}
        </ul>
        <details open={from.extraPermissions.length > 0 || undefined}>
          <summary className="w-fit cursor-pointer rounded-sm text-sm">Add single permissions</summary>
          <ul className="flex flex-col gap-3 pt-3">
            {EXTRA_PERMISSIONS.map((permission: Permission) => {
              const included = fromRoles.has(permission);
              return (
                <li key={permission} className="flex items-start gap-3">
                  <Checkbox
                    id={`extra-${id}-${permission}`}
                    checked={included || to.extraPermissions.includes(permission)}
                    disabled={busy || included || (isSelf && !from.extraPermissions.includes(permission))}
                    onCheckedChange={(checked) => setTo((now) => ({ ...now, extraPermissions: toggle(now.extraPermissions, permission, checked === true) }))}
                  />
                  <Label htmlFor={`extra-${id}-${permission}`} className="leading-snug">
                    {PERMISSIONS[permission]}
                    {included && <span className="font-normal text-muted-foreground"> (from a role)</span>}
                  </Label>
                </li>
              );
            })}
          </ul>
        </details>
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
