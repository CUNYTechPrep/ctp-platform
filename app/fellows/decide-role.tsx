"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/sonner";

import { WhyBox } from "@/components/ctp/why-box";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { saysWhy } from "@/lib/admin/audit-note";
import { roleBadgeLabel, type RoleBadgeKind } from "@/lib/badges/badges";

/** Gives the badge for a role in one sprint, or says that the sprint doesn't give it. Nothing is saved before the question is answered. */
export function DecideRole({ userId, name, teamId, sprint, role, met, declined }: { userId: string; name: string; teamId: string; sprint: number; role: RoleBadgeKind; met: boolean; declined: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // It stays while the window closes, so its words don't change on the way out.
  const [give, setGive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const badge = roleBadgeLabel(role);
  const needed = give && !met;
  const ask = (next: boolean) => {
    // A click outside the window can close it by accident, so what they wrote is still there for the same question.
    if (next !== give) setWhy("");
    setGive(next);
    setOpen(true);
  };

  async function save() {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/badges/roles", { method: "POST", signal: AbortSignal.timeout(10_000), headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ userId, teamId, sprint, role, give, note: why }) });
      if (response.ok) toast.success(give ? `${name} has the ${badge} badge now` : `Sprint ${sprint} doesn't give ${name} the ${badge} badge`);
      else {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        toast.error("Nothing was changed", { description: body?.message ?? "Try again in a moment." });
        if (response.status !== 409) return;
      }
      setOpen(false);
      setWhy("");
      router.refresh();
    } catch {
      toast.error("We couldn't tell if that was saved", { description: "Check your connection, then reload the page to see their badges." });
    } finally {
      setBusy(false);
    }
  }

  const about = <span className="sr-only"> for Sprint {sprint}</span>;
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant={met ? "default" : "outline"} onClick={() => ask(true)}>Give {badge}{about}</Button>
      {met && !declined && <Button size="sm" variant="outline" onClick={() => ask(false)}>Not this time{about}</Button>}
      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{give ? `Give ${name} the ${badge} badge?` : `Leave Sprint ${sprint} without the ${badge} badge?`}</DialogTitle>
            <DialogDescription>
              {give ? (met ? `They met what ${badge} asks for in Sprint ${sprint}.` : `Not everything that ${badge} asks for was met in Sprint ${sprint}, or it wasn't counted.`) : `${name} leaves the list for this sprint. They don't see this, and you can still give it later.`} The audit log keeps who did this and when.
            </DialogDescription>
          </DialogHeader>
          <WhyBox value={why} onChange={setWhy} needed={needed} disabled={busy} />
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => (setOpen(false), setWhy(""))} disabled={busy}>Go back</Button>
            <Button onClick={() => void save()} disabled={busy || !saysWhy(why, needed)}>{busy ? "Saving..." : give ? `Give ${badge}` : "Not this time"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
