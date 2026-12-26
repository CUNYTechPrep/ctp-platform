"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { KeyHolder, KeyKind } from "@/lib/ai/router-keys";

import { fellowInList } from "./fellow-in-list";

const NOBODY = "nobody";

/** Says which fellow uses a key. */
export function ChooseWho({ routerId, keyName, kind, who, fellows }: { routerId: string; keyName: string; kind: KeyKind; who: KeyHolder | null; fellows: KeyHolder[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(who?.id ?? NOBODY);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/router-keys", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ routerId, kind, userId: picked === NOBODY ? null : picked }) });
      if (response.ok) {
        toast.success("Saved");
        setOpen(false);
      } else {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        toast.error("Nothing was changed", { description: body?.message ?? "Try again in a moment." });
      }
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
        if (next) setPicked(who?.id ?? NOBODY);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          {who ? "Change" : "Choose who"}
          <span className="sr-only"> uses key {keyName}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="grid-cols-1">
        <DialogHeader>
          <DialogTitle>Who uses key {keyName}?</DialogTitle>
          <DialogDescription>{kind === "CODE" ? "They see what it used on their profile." : "It only says whose it is. The key itself doesn't change."}</DialogDescription>
        </DialogHeader>
        <Select value={picked} onValueChange={setPicked} disabled={busy}>
          <SelectTrigger className="w-full" aria-label="Fellow">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NOBODY}>Nobody</SelectItem>
            {fellows
              .filter((fellow) => fellow.active || fellow.id === who?.id)
              .map((fellow) => (
                <SelectItem key={fellow.id} value={fellow.id}>
                  {fellowInList(fellow)}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button onClick={() => void save()} disabled={busy || picked === (who?.id ?? NOBODY)}>
            {busy ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
