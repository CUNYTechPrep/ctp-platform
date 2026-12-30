"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { grantRefusal } from "@/lib/admin/scope";
import { sameExtras, type GrantExtras } from "@/lib/invitations/extras";
import type { Who } from "@/lib/permissions";
import { ROLE_LABELS, type Role } from "@/lib/roles";

import { ExtrasFields } from "./extras-fields";

/** Changes what an open invitation gives besides its role. Accepting it takes what's saved by then. */
export function ChangeGrant({ id, who, role, extras: from, actor }: { id: string; who: string; role: Role; extras: GrantExtras; actor: Who }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(from);
  const [busy, setBusy] = useState(false);
  const problem = grantRefusal(actor, { role, ...to });

  async function save() {
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/invitations/${encodeURIComponent(id)}/grant`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ from, to }) });
      if (response.ok) toast.success(`Changed the invitation of ${who}`);
      else {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        toast.error("Nothing was changed", { description: body?.message ?? "Try again in a moment." });
        if (response.status !== 409 && response.status !== 404) return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("We couldn't tell if that was saved", { description: "Check your connection, then reload the page." });
    } finally {
      setBusy(false);
    }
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
          Change<span className="sr-only"> what the invitation for {who} gives</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Invitation of {who}</DialogTitle>
          <DialogDescription>It makes them {ROLE_LABELS[role]}. If you change it, it&apos;s from you from then on.</DialogDescription>
        </DialogHeader>
        <ExtrasFields id={`change-${id}`} role={role} value={to} onChange={setTo} actor={actor} disabled={busy} />
        <p role="status" className="text-sm text-destructive empty:hidden">
          {problem}
        </p>
        <DialogFooter>
          <Button disabled={busy || problem !== null || sameExtras(from, to)} onClick={() => void save()}>
            {busy ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
