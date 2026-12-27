"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { KeyHolder, KeyKind } from "@/lib/ai/router-keys";

import { closeListFirst, NOBODY, PersonBox, personIn, personText } from "./person-box";

/** Says who uses a key. */
export function ChooseWho({ routerId, keyName, kind, who, people }: { routerId: string; keyName: string; kind: KeyKind; who: KeyHolder | null; people: KeyHolder[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const before = who ? personText(who) : NOBODY;
  const [text, setText] = useState(before);
  const [busy, setBusy] = useState(false);

  const picked = personIn(people, text);

  async function save() {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/router-keys", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ routerId, kind, userId: picked?.id ?? null }) });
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
        if (next) setText(before);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          {who ? "Change" : "Choose who"}
          <span className="sr-only"> uses key {keyName}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="grid-cols-1" onEscapeKeyDown={closeListFirst}>
        <DialogHeader>
          <DialogTitle>Who uses key {keyName}?</DialogTitle>
          <DialogDescription>{kind === "CODE" ? "A fellow sees what it used on their dashboard." : "It only says whose it is. The key itself doesn't change."}</DialogDescription>
        </DialogHeader>
        <PersonBox people={people.filter((person) => person.as !== null || person.id === who?.id)} text={text} onText={setText} nobody busy={busy} />
        <DialogFooter>
          <Button onClick={() => void save()} disabled={busy || text === before || (!picked && text !== NOBODY)}>
            {busy ? "Saving..." : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
