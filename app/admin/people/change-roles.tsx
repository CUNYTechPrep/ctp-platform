"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { WhyBox } from "@/components/ctp/why-box";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { saysWhy } from "@/lib/admin/audit-note";
import { roleChangeProblem, sameRoles, signInNote, STAFF_NOTE } from "@/lib/admin/role-change";
import { ROLES, ROLE_LABELS, rolesInWords, type Role } from "@/lib/roles";
import { isTeachingRole } from "@/lib/teaching";

import { saveRoles } from "./save-roles";
import { askWhatGoes, TakeOffStaff } from "./take-off-staff";

export type PersonWithRoles = { id: string; name: string; email: string; roles: Role[] };

/**
 * Tick the roles someone has. It asks once more before anyone becomes staff, and before
 * a change that signs the person out. Whoever leaves staff loses more than the role, so it shows what. The server checks all of it again.
 */
export function ChangeRoles({ person, isSelf, gives = ROLES }: { person: PersonWithRoles; isSelf: boolean; /** The roles that the one who looks can give and take. */ gives?: readonly Role[] }) {
  const { id, name, email, roles: from } = person;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState<Role[]>([]);
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState<Awaited<ReturnType<typeof askWhatGoes>>>(null);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");

  const same = sameRoles(from, to);
  const problem = roleChangeProblem({ from, to, isSelf });
  const becomesStaff = to.includes("STAFF") && !from.includes("STAFF");
  const leavesStaff = from.includes("STAFF") && !to.includes("STAFF");
  const note = problem ? null : signInNote(from, to, email);

  async function save() {
    setBusy(true);
    const result = await saveRoles({ userId: id, from, to, ...(becomesStaff ? { note: why } : {}) }, to.length === 1 ? `${name} is ${ROLE_LABELS[to[0]!]} now` : `${name} has these roles now: ${rolesInWords(to)}`);
    setBusy(false);
    if (result === "failed") return;
    done();
  }

  function done() {
    setOpen(false);
    router.refresh();
  }

  async function next() {
    if (!leavesStaff) return becomesStaff || note ? setAsking(true) : save();
    setBusy(true);
    setLeaving(await askWhatGoes({ userId: id, from, to }));
    setBusy(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) {
          setTo([...from]);
          setAsking(false);
          setLeaving(null);
          setWhy("");
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Change<span className="sr-only"> the roles of {name}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto">
        {leaving ? (
          <TakeOffStaff name={name} change={{ userId: id, from, to }} asked={leaving} note={note} onBack={() => setLeaving(null)} onDone={done} onBusy={setBusy} />
        ) : asking ? (
          <>
            <DialogHeader>
              <DialogTitle>{becomesStaff ? `Make ${name} staff?` : `Change the roles of ${name}?`}</DialogTitle>
              <DialogDescription>
                From {rolesInWords(from)} to {rolesInWords(to)}. The audit log keeps who did this and when.
              </DialogDescription>
            </DialogHeader>
            {becomesStaff ? <p className="text-sm">{STAFF_NOTE}</p> : null}
            {note ? <p className="text-sm">{note}</p> : null}
            {becomesStaff ? <WhyBox value={why} onChange={setWhy} needed disabled={busy} /> : null}
            <DialogFooter className="gap-2">
              <Button variant="ghost" onClick={() => setAsking(false)} disabled={busy}>
                Go back
              </Button>
              <Button onClick={() => void save()} disabled={busy || !saysWhy(why, becomesStaff)}>
                {busy ? "Saving..." : becomesStaff ? "Make them staff" : "Change roles"}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Roles of {name}</DialogTitle>
              <DialogDescription>They can open whatever any of their roles allows. A change counts from the next page they open.</DialogDescription>
            </DialogHeader>
            <ul className="flex flex-col gap-3">
              {ROLES.filter((role) => !isTeachingRole(role)).map((role) => (
                <li key={role} className="flex items-center gap-3">
                  <Checkbox
                    id={`role-${id}-${role}`}
                    checked={to.includes(role)}
                    // Their own Staff role: the server refuses it as well.
                    disabled={busy || !gives.includes(role) || (isSelf && role === "STAFF" && from.includes("STAFF"))}
                    onCheckedChange={(checked) => setTo((now) => (checked === true ? [...now, role] : now.filter((each) => each !== role)))}
                  />
                  <Label htmlFor={`role-${id}-${role}`}>{ROLE_LABELS[role]}</Label>
                </li>
              ))}
            </ul>
            {from.some(isTeachingRole) ? <p className="text-sm text-muted-foreground">Instructor and TA are under Teaching.</p> : null}
            {isSelf && from.includes("STAFF") ? <p className="text-sm text-muted-foreground">Only someone else on staff can take your Staff role away.</p> : null}
            <p role="status" className="text-sm text-destructive empty:hidden">
              {problem}
            </p>
            <DialogFooter>
              <Button disabled={busy || same || problem !== null} onClick={() => void next()}>
                {busy ? (leavesStaff ? "Looking..." : "Saving...") : "Save"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
