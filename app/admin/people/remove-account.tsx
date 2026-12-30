"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { WhyBox } from "@/components/ctp/why-box";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { saysWhy } from "@/lib/admin/audit-note";
import type { Role } from "@/lib/roles";

export type PersonToRemove = { id: string; name: string; email: string; roles: Role[]; /** How many router keys are linked to them. */ keys: number };

/** Closes someone's account, once staff have read what goes and what stays. The server checks all of it again. */
export function RemoveAccount({ person: { id, name, email, roles, keys } }: { person: PersonToRemove }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [why, setWhy] = useState("");

  async function remove() {
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch("/api/admin/people/remove", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ userId: id, note: why }) });
      const body = (await response.json().catch(() => null)) as { message?: string; pictureLeft?: boolean } | null;
      if (response.ok) {
        toast.success(`The account of ${name} was removed`, { description: body?.pictureLeft ? "Nobody can open their picture anymore, but its file couldn't be deleted. Tell the platform team." : "What's kept is under Closed." });
        setOpen(false);
        router.refresh();
      } else setProblem(body?.message ?? "That didn't work. Reload the page to see if the account is still open, then try again.");
    } catch {
      setProblem("We couldn't tell if that worked. Check your connection, then reload the page to see if the account is still open.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setProblem(null);
        if (next) setWhy("");
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-destructive">
          Remove<span className="sr-only"> the account of {name}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Remove the account of {name}?</DialogTitle>
          <DialogDescription className="break-words">{email}. There&apos;s no button to undo this.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <div>
            <p className="font-medium">What goes</p>
            <ul className="list-disc pl-5">
              <li>{keys === 0 ? "They have no router keys to turn off." : `${keys === 1 ? "Their router key is" : `Their ${keys} router keys are`} turned off first, for good.`}</li>
              <li>They&apos;re signed out and can&apos;t sign in again, not even with a new invitation.</li>
              <li>Their profile, picture and badges are deleted.</li>
              <li>They leave the directory, their cohorts and their sections.</li>
              {roles.includes("STAFF") && <li>They&apos;re on staff. Their staff roles go, and open invitations they sent stop working.</li>}
            </ul>
          </div>
          <div>
            <p className="font-medium">What stays, for staff only</p>
            <ul className="list-disc pl-5">
              <li>Their name, their homework and what they used of Claude&apos;s help.</li>
              <li>A router key that a team owns. It keeps working for the team&apos;s project.</li>
              <li>The numbers on the AI pages stay the same.</li>
            </ul>
          </div>
          <WhyBox value={why} onChange={setWhy} needed disabled={busy} />
          {problem && (
            <Alert variant="destructive">
              <AlertDescription className="break-words">{problem}</AlertDescription>
            </Alert>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={() => void remove()} disabled={busy || !saysWhy(why)}>
            {busy ? "Removing..." : problem ? "Try again" : "Remove account"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
