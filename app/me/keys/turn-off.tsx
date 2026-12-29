"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";

/** Turns off a key for good, after a question. */
export function TurnOff({ id, name, team }: { id: string; name: string; /** Whose site may use it. Null for their own key. */ team: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function turnOff() {
    setBusy(true);
    setError(null);
    const response = await fetch("/api/me/keys/off", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
    const said = response && !response.ok ? ((await response.json().catch(() => null)) as { message?: string } | null) : null;
    setBusy(false);
    if (response?.ok) {
      toast.success(`${name} is turned off`);
      setOpen(false);
    } else setError(said?.message ?? "We couldn't tell if that worked. Reload the page in a minute and look at the key.");
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (busy) return; setError(null); setOpen(next); }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">Turn off<span className="sr-only"> {name}</span></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Turn off {name}?</DialogTitle>
          <DialogDescription>
            {team ? `If the site of ${team} still uses this key, its AI stops working. Put a new key in the project's settings first.` : "Whatever uses this key stops working at once."} Nobody can turn it on again.
          </DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm font-medium">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Keep it</Button>
          <Button variant="destructive" onClick={() => void turnOff()} disabled={busy}>{busy ? "Turning off..." : "Turn it off"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
