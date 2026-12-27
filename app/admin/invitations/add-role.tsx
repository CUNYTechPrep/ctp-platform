"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { WhyBox } from "@/components/ctp/why-box";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { saysWhy } from "@/lib/admin/audit-note";
import { CANNOT_COMBINE, roleChangeProblem, signInNote, STAFF_NOTE } from "@/lib/admin/role-change";
import { withTeaching } from "@/lib/admin/teaching-change";
import { canCombine } from "@/lib/auth/policy";
import { accessOf, type GrantExtras } from "@/lib/invitations/extras";
import type { AccountFound } from "@/lib/invitations/service";
import { ROLE_LABELS, rolesInWords, type Role } from "@/lib/roles";
import { isTeachingRole, sameTeaching, tidyTeaching } from "@/lib/teaching";

import { saveRoles } from "../people/save-roles";
import { saveStaffAccess } from "../people/save-staff-access";
import { saveTeaching } from "../people/save-teaching";

export type RoleToAdd = { account: AccountFound; role: Role; cohortId: string; organizationId: string; extras: GrantExtras };

/** For an invitation to someone who has an account: adds the role to the account, once staff have seen whose it is. */
export function AddRole({ asked, onClose }: { asked: RoleToAdd; onClose: (added: boolean) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const { account, role, cohortId, organizationId, extras } = asked;
  const name = account.name.trim() || account.email;
  // An invitation only ever adds to what someone has.
  const teaching = tidyTeaching({ INSTRUCTOR: [...account.teaching.INSTRUCTOR, ...extras.instructorTracks], TA: [...account.teaching.TA, ...extras.taTracks] });
  const teachesMore = !sameTeaching(teaching, account.teaching);
  const has = isTeachingRole(role) ? !teachesMore : account.roles.includes(role);
  const to = isTeachingRole(role) ? withTeaching(account.roles, teaching) : [...new Set([...account.roles, role])];
  const place = cohortId || organizationId;
  const problem = has && !place ? `They are ${ROLE_LABELS[role]} already, so there's nothing to add.` : isTeachingRole(role) ? (canCombine(to) ? null : CANNOT_COMBINE) : roleChangeProblem({ from: account.roles, to, isSelf: false });
  const staffNow = role === "STAFF" && !has;
  const note = signInNote(account.roles, to, account.email);

  async function add() {
    setBusy(true);
    if (isTeachingRole(role)) {
      const saved = await saveTeaching({ userId: account.id, from: account.teaching, to: teaching }, `${name} is ${rolesInWords(to)} now`);
      setBusy(false);
      onClose(saved);
      return router.refresh();
    }
    const result = await saveRoles({ userId: account.id, from: account.roles, to, cohortId, organizationId, ...(staffNow ? { note: why } : {}) }, has ? `${name} was added` : `${name} is ${rolesInWords(to)} now`);
    // The role is there by now, so each of these says itself if it didn't work.
    if (result === "saved" && staffNow) {
      if (extras.staffRoles.length + extras.extraPermissions.length > 0) await saveStaffAccess({ userId: account.id, from: { staffRoles: [], extraPermissions: [] }, to: accessOf(extras), note: why }, `Saved what ${name} can do`);
      if (teachesMore) await saveTeaching({ userId: account.id, from: account.teaching, to: teaching }, `Saved what ${name} teaches`);
    }
    setBusy(false);
    if (result === "failed") return;
    onClose(result === "saved");
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={() => !busy && onClose(false)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{has ? `${name} has an account` : `Add ${ROLE_LABELS[role]} to the account of ${name}?`}</DialogTitle>
          <DialogDescription>
            {account.email} is {rolesInWords(account.roles)} now{account.suspended ? ", and suspended" : ""}. They don&apos;t need an invitation.
          </DialogDescription>
        </DialogHeader>
        {problem ? (
          <p className="text-sm">{problem}</p>
        ) : (
          <div className="flex flex-col gap-2 text-sm">
            {has ? <p>You can still add them to the cohort or organization you picked.</p> : <p>They keep the roles they have.</p>}
            {account.suspended ? <p>The account stays suspended.</p> : null}
            {staffNow ? <p>{STAFF_NOTE}</p> : null}
            {note ? <p>{note}</p> : null}
            {staffNow ? <WhyBox value={why} onChange={setWhy} needed disabled={busy} /> : null}
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button variant={problem ? "default" : "ghost"} onClick={() => onClose(false)} disabled={busy}>
            {problem ? "Close" : "Cancel"}
          </Button>
          {problem ? null : (
            <Button onClick={() => void add()} disabled={busy || !saysWhy(why, staffNow)}>
              {busy ? "Saving..." : has ? "Add them" : `Add ${ROLE_LABELS[role]}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
