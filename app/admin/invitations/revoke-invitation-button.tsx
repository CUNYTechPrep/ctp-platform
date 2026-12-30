"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";

// Revoke a pending invitation after a confirmation. The server re-checks that it is still pending.
export function RevokeInvitationButton({ id, who }: { id: string; who: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function revoke() {
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/invitations/${encodeURIComponent(id)}/revoke`, {
        method: "POST",
        headers: { Accept: "application/json" },
      });
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      if (!response.ok) {
        toast.error("The invitation was not revoked", { description: body?.message ?? "Try again in a moment." });
        return;
      }
      toast.success("Invitation revoked", { description: `${who} can no longer use it.` });
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("The invitation was not revoked", { description: "Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Revoke<span className="sr-only"> invitation for {who}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Revoke this invitation?</DialogTitle>
          <DialogDescription>
            {who} will not be able to use it to sign in. This is recorded in the audit log and cannot be undone; create a new invitation if needed.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Keep invitation</Button>
          </DialogClose>
          <Button variant="destructive" onClick={() => void revoke()} disabled={busy}>
            {busy ? "Revoking..." : "Revoke invitation"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
