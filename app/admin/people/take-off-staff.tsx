"use client";

import { useState } from "react";

import { WhyBox } from "@/components/ctp/why-box";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { saysWhy } from "@/lib/admin/audit-note";
import { accessInWords } from "@/lib/admin/staff-access";
import type { StaffLeaves } from "@/lib/admin/take-off-staff";
import { mayUse, modelsInWords } from "@/lib/ai/models";
import { ROLE_LABELS, rolesInWords, type Role } from "@/lib/roles";

type Change = { userId: string; from: Role[]; to: Role[] };
type Asked = { leaves: StaffLeaves; seen: string };

const FAILED = "That didn't work. Try again in a moment.";

async function send(change: Change & { seen: string | null; note?: string }): Promise<{ ok: true; answer: Asked } | { ok: false; message: string }> {
  try {
    const response = await fetch("/api/admin/people/take-off-staff", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(change) });
    const body = (await response.json().catch(() => null)) as (Partial<Asked> & { message?: string }) | null;
    return response.ok && body?.leaves && body.seen ? { ok: true, answer: { leaves: body.leaves, seen: body.seen } } : { ok: false, message: body?.message ?? FAILED };
  } catch {
    return { ok: false, message: change.seen === null ? FAILED : "We couldn't tell if that worked. Check your connection, then reload the page to see their roles." };
  }
}

/** Asks the server what someone loses with the Staff role. Null when it can't say, and then a message was shown. */
export async function askWhatGoes(change: Change): Promise<Asked | null> {
  const result = await send({ ...change, seen: null });
  if (result.ok) return result.answer;
  toast.error("Nothing was changed", { description: result.message });
  return null;
}

/** "1 router key" */
const count = (number: number, one: string) => `${number} ${one}${number === 1 ? "" : "s"}`;

/** What goes when someone leaves staff, inside the dialog for their roles. Nothing is saved before the second button. */
export function TakeOffStaff({ name, change, asked: { leaves, seen }, note, onBack, onDone, onBusy }: { name: string; change: Change; asked: Asked; note: string | null; onBack: () => void; onDone: () => void; onBusy: (busy: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  const { access, sections, keys, accounts, invitations, stays } = leaves;

  async function takeOff() {
    setBusy(true);
    onBusy(true);
    setProblem(null);
    const result = await send({ ...change, seen, note: why });
    setBusy(false);
    onBusy(false);
    if (!result.ok) return setProblem(result.message);
    toast.success(`${name} isn't on staff anymore`);
    onDone();
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Take {name} off staff?</DialogTitle>
        <DialogDescription>
          From {rolesInWords(change.from)} to {rolesInWords(change.to)}. The audit log keeps all of it, but no button brings it back.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3 text-sm">
        <p className="font-medium">What goes</p>
        <ul className="list-disc space-y-1 pl-5 break-words">
          <li>Staff roles: {access.staffRoles.length + access.extraPermissions.length > 0 ? accessInWords(access) : "none"}.</li>
          <li>
            {sections.length === 0 ? (stays.sections.length > 0 ? "No section." : "They don't look after a section.") : "Their place in these sections:"}
            {sections.length > 0 && (
              <ul className="list-[circle] pl-5">
                {sections.map((section) => (
                  <li key={`${section.cohort} ${section.name}`}>
                    {section.name}, {section.cohort} ({section.role === "TA" ? "TA" : "Instructor"})
                  </li>
                ))}
              </ul>
            )}
          </li>
          <li>{keys === 0 ? (stays.keys > 0 ? "No router key." : "They have no router keys.") : `${count(keys, "router key")}, turned off for good.`}</li>
          {accounts > 0 && <li>{count(accounts, "model backend")} they own.</li>}
          <li>
            {invitations.length === 0 ? "They have no open invitations." : `${count(invitations.length, "open invitation")} they sent. Invite these people again if they should still come in:`}
            {invitations.length > 0 && (
              <ul className="max-h-40 list-[circle] overflow-y-auto pl-5" tabIndex={0} aria-label="Open invitations they sent">
                {invitations.map(({ who, role }) => (
                  <li key={`${who} ${role}`}>
                    {who} ({ROLE_LABELS[role]})
                  </li>
                ))}
              </ul>
            )}
          </li>
        </ul>
        {stays.sections.length + stays.keys > 0 && (
          <>
            <p className="font-medium">What stays</p>
            <ul className="list-disc space-y-1 pl-5 break-words">
              {stays.sections.length > 0 && <li>They&apos;re still in {stays.sections.join("; ")}, because they stay an instructor or a TA.</li>}
              {stays.keys > 0 && <li>{count(stays.keys, "router key")} of their own, with the limits they have now. That goes for separate limits and for ones that staff raised too. They stop working for every model except {modelsInWords(mayUse({ saved: null, team: false }))}.</li>}
            </ul>
          </>
        )}
        {note && <p>{note}</p>}
        <WhyBox value={why} onChange={setWhy} needed disabled={busy} />
        {problem && (
          <Alert variant="destructive">
            <AlertDescription className="break-words">{problem}</AlertDescription>
          </Alert>
        )}
      </div>
      <DialogFooter className="gap-2">
        <Button variant="ghost" onClick={onBack} disabled={busy}>
          Go back
        </Button>
        <Button variant="destructive" onClick={() => void takeOff()} disabled={busy || !saysWhy(why)}>
          {busy ? "Taking them off..." : problem ? "Try again" : "Take off staff"}
        </Button>
      </DialogFooter>
    </>
  );
}
