"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { WhyBox } from "@/components/ctp/why-box";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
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

/** What was added next to the role. `unsure` is for an answer that never came: it may be saved, or not. */
type Parts = { roles: readonly Role[]; saved: string[]; not: string[]; unsure: string[] };

/** For an invitation to someone who has an account: adds the role to the account, once staff have seen whose it is. */
export function AddRole({ asked, onClose }: { asked: RoleToAdd; onClose: (added: boolean) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  /** The role was added, and this is what they should know about the rest. */
  const [partly, setPartly] = useState<Parts | null>(null);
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
    toast.clearError();
    setBusy(true);
    if (isTeachingRole(role)) {
      const saved = await saveTeaching({ userId: account.id, from: account.teaching, to: teaching }, `${name} is ${rolesInWords(to)} now`);
      setBusy(false);
      if (!saved) return;
      onClose(saved === "saved");
      return router.refresh();
    }
    const result = await saveRoles({ userId: account.id, from: account.roles, to, cohortId, organizationId, ...(staffNow ? { note: why } : {}) }, has ? `${name} was added` : `${name} is ${rolesInWords(to)} now`);
    const parts: Parts = { roles: to, saved: [], not: [], unsure: [] };
    const listFor = (answer: "saved" | "look-again" | false | null) => (answer === "saved" ? parts.saved : answer === null ? parts.unsure : parts.not);
    const allSaved = () => parts.not.length + parts.unsure.length === 0;
    if (result === "saved" && staffNow) {
      if (extras.staffRoles.length + extras.extraPermissions.length > 0) {
        const access = await saveStaffAccess({ userId: account.id, from: { staffRoles: [], extraPermissions: [] }, to: accessOf(extras), note: why }, `Saved what ${name} can do`);
        listFor(access).push("what they can do as staff");
      }
      if (teachesMore) {
        // "It worked" would take the error away.
        const taught = await saveTeaching({ userId: account.id, from: account.teaching, to: teaching }, !allSaved() ? null : `Saved what ${name} teaches`);
        listFor(taught).push("what they teach");
        if (taught === "saved") parts.roles = withTeaching(to, teaching);
      }
    }
    setBusy(false);
    if (result === "failed") return;
    if (!allSaved()) return setPartly(parts);
    onClose(result === "saved");
    router.refresh();
  }

  function close() {
    onClose(partly !== null);
    if (partly) router.refresh();
  }

  return (
    <Dialog open onOpenChange={() => !busy && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{partly ? (partly.not.length > 0 ? "Not everything was saved" : "Check what was saved") : has ? `${name} has an account` : `Add ${ROLE_LABELS[role]} to the account of ${name}?`}</DialogTitle>
          <DialogDescription>
            {account.email} is {rolesInWords(partly ? partly.roles : account.roles)} now{account.suspended ? ", and suspended" : ""}. They don&apos;t need an invitation.
          </DialogDescription>
        </DialogHeader>
        {partly ? (
          <div role="alert" className="grid gap-2 text-sm">
            <p>Saved: {["the role", ...partly.saved].join(", ")}.</p>
            {partly.not.length > 0 ? <p>Not saved: {partly.not.join(", ")}. Look them up on the People page, and set it there.</p> : null}
            {partly.unsure.length > 0 ? <p>We couldn&apos;t tell if this was saved: {partly.unsure.join(", ")}. Look them up on the People page to see.</p> : null}
          </div>
        ) : problem ? (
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
          <Button variant={problem || partly ? "default" : "ghost"} onClick={close} disabled={busy}>
            {problem || partly ? "Close" : "Cancel"}
          </Button>
          {problem || partly ? null : (
            <Button onClick={() => void add()} disabled={busy || !saysWhy(why, staffNow)}>
              {busy ? "Saving..." : has ? "Add them" : `Add ${ROLE_LABELS[role]}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
