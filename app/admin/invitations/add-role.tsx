"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { roleChangeProblem, signInNote, STAFF_NOTE } from "@/lib/admin/role-change";
import type { AccountFound } from "@/lib/invitations/service";
import { canHaveAccount, ROLE_LABELS, rolesInWords, type AccountRole } from "@/lib/roles";

import { saveRoles } from "../people/save-roles";

export type RoleToAdd = { account: AccountFound; role: AccountRole; cohortId: string; organizationId: string };

/** For an invitation to someone who has an account: adds the role to the account, once staff have seen whose it is. */
export function AddRole({ asked, onClose }: { asked: RoleToAdd; onClose: (added: boolean) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { account, role, cohortId, organizationId } = asked;
  const name = account.name.trim() || account.email;
  const has = account.roles.includes(role);
  const to = [...new Set([...account.roles.filter(canHaveAccount), role])];
  const place = cohortId || organizationId;
  const problem = has && !place ? `They are ${ROLE_LABELS[role]} already, so there's nothing to add.` : roleChangeProblem({ from: account.roles, to, isSelf: false });
  const note = signInNote(account.roles, to, account.email);

  async function add() {
    setBusy(true);
    const result = await saveRoles({ userId: account.id, from: account.roles, to, cohortId, organizationId }, has ? `${name} was added` : `${name} is ${rolesInWords(to)} now`);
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
            {role === "STAFF" && !has ? <p>{STAFF_NOTE}</p> : null}
            {note ? <p>{note}</p> : null}
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button variant={problem ? "default" : "ghost"} onClick={() => onClose(false)} disabled={busy}>
            {problem ? "Close" : "Cancel"}
          </Button>
          {problem ? null : (
            <Button onClick={() => void add()} disabled={busy}>
              {busy ? "Saving..." : has ? "Add them" : `Add ${ROLE_LABELS[role]}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
