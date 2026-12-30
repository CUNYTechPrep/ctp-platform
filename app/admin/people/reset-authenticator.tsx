"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "@/components/ui/sonner";

import { useMenuWindow, WindowTrigger } from "@/components/ctp/menu-window";
import { WhyBox } from "@/components/ctp/why-box";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { saysWhy } from "@/lib/admin/audit-note";

/** For someone who lost their phone and their backup codes. Admins only, and the server checks it again. */
export function ResetAuthenticator({ person: { id, name } }: { person: { id: string; name: string } }) {
  const router = useRouter();
  const { open, setOpen, onCloseAutoFocus } = useMenuWindow();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [why, setWhy] = useState("");

  async function reset() {
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch("/api/admin/people/authenticator", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ userId: id, note: why }) });
      if (response.ok) {
        toast.success(`The authenticator app of ${name} was reset`, { description: "They connect one again: from their dashboard if they use GitHub, or after their next sign-in link." });
        setOpen(false);
        router.refresh();
      } else setProblem(((await response.json().catch(() => null)) as { message?: string } | null)?.message ?? "That didn't work. Reload the page, then try again.");
    } catch {
      setProblem("We couldn't tell if that worked. Check your connection, then reload the page.");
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
      <WindowTrigger>
        <Button variant="ghost" size="sm">
          Reset app<span className="sr-only"> for signing in, of {name}</span>
        </Button>
      </WindowTrigger>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus} className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Reset the authenticator app of {name}?</DialogTitle>
          <DialogDescription>First make sure that it&apos;s really them who asks, for example on a call. If they never used GitHub here, whoever can open their email can connect an app after this.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <ul className="list-disc pl-5">
            <li>They&apos;re signed out everywhere.</li>
            <li>Their app and their backup codes stop working.</li>
            <li>They connect an app again. Someone who uses GitHub does it from their dashboard, and anyone else after their next sign-in link.</li>
          </ul>
          <WhyBox value={why} onChange={setWhy} needed disabled={busy} />
          {problem && (
            <Alert variant="destructive">
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void reset()} disabled={busy || !saysWhy(why)}>
            {busy ? "Resetting..." : "Reset it"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
