"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Combobox } from "@/components/ctp/combobox";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { Partner } from "@/lib/ai/backend-owners";

import { closeListFirst } from "../person-box";
import { sendChange } from "../send-change";

function useSetOwner(done: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function send(body: { backend: string; userId: string; owner: boolean }) {
    setBusy(true);
    const answer = await sendChange("/api/admin/backend-owners", body, { method: "POST" });
    setBusy(false);
    if (answer.ok) toast.success(done);
    else toast.error("Nothing was changed", { description: answer.message });
    router.refresh();
    return answer.ok;
  }
  return { busy, send };
}

const textOf = ({ name, handle }: Partner) => (name === handle ? name : `${name}, ${handle}`);

/** Lets an EPL partner see the account they pay for. */
export function AddOwner({ backend, name, partners }: { backend: string; name: string; partners: Partner[] }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const { busy, send } = useSetOwner("Owner added");
  const picked = partners.find((partner) => textOf(partner) === text);
  async function add(event: FormEvent) {
    event.preventDefault();
    if (picked && !busy && (await send({ backend, userId: picked.id, owner: true }))) setOpen(false);
  }
  return (
    <Dialog open={open} onOpenChange={(next) => { if (busy) return; setText(""); setOpen(next); }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">Add owner<span className="sr-only"> of {name}</span></Button>
      </DialogTrigger>
      <DialogContent className="grid-cols-1" onEscapeKeyDown={closeListFirst}>
        <DialogHeader>
          <DialogTitle>Add an owner of {name}</DialogTitle>
          <DialogDescription>They see the names of the fellows who use it, and about how much of its monthly limit is used once at least five fellows use it. They can set a monthly limit of their own.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void add(event)} className="grid gap-4">
          <Combobox label="EPL partner" placeholder="Type a name" value={text} onChange={setText} options={partners.map((partner) => ({ value: textOf(partner) }))} noMatch="Nobody by that name. An owner has an account with the EPL Partner role." readOnly={busy} />
          <DialogFooter>
            <Button type="submit" disabled={busy || !picked}>{busy ? "Saving..." : "Add owner"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function TakeOwnerOff({ backend, userId, who, name }: { backend: string; userId: string; who: string; name: string }) {
  const { busy, send } = useSetOwner("Owner removed");
  return (
    <Button variant="ghost" size="sm" disabled={busy} onClick={() => void send({ backend, userId, owner: false })}>
      Remove<span className="sr-only"> {who} as an owner of {name}</span>
    </Button>
  );
}
