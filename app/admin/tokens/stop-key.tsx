"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

import { AnswerNote } from "./answer-note";
import { sendChange, type Answer } from "./send-change";

type State = "active" | "paused" | "off";
const DONE: Record<State, string> = { active: "Resumed", paused: "Paused", off: "Turned off" };

/** Pauses, resumes or turns off a key. It works on every key, so the dialog says who would notice. */
export function StopKey({ routerId, keyName, state, who }: { routerId: string; keyName: string; state?: "paused" | "off"; /** Their name when it's linked, or a team's site. */ who: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Why it can't work again: there isn't enough money for it. */
  const [answer, setAnswer] = useState<Answer | null>(null);
  if (state === "off") return null;

  async function change(next: State) {
    setBusy(true);
    setAnswer(null);
    const result = await sendChange("/api/admin/router-keys/state", { routerId, state: next }, { method: "POST" });
    setBusy(false);
    if (result.ok) {
      toast.success(DONE[next], { description: "It can take a minute until the key and this table follow." });
      setOpen(false);
    } else if (result.over.length > 0) setAnswer(result);
    else toast.error("Check the key", { description: result.message });
    router.refresh();
  }

  const paused = state === "paused";
  return (
    <Dialog open={open} onOpenChange={(next) => { if (busy) return; setAnswer(null); setOpen(next); }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          {paused ? "Resume" : "Stop"}
          <span className="sr-only"> key {keyName}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="grid-cols-1">
        <DialogHeader>
          <DialogTitle>{paused ? `Resume key ${keyName}?` : `Stop key ${keyName}?`}</DialogTitle>
          <DialogDescription>
            {who ? `${who} uses it.` : "It isn't linked to anyone, so an app may be using it."} What it used stays in the numbers, whatever you pick.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <AnswerNote answer={answer} />
          <div className="grid justify-items-start gap-2">
            <p className="text-sm">{paused ? "It works again, the way it did before." : "Pause it, and it doesn't work until you resume it."}</p>
            <Button onClick={() => void change(paused ? "active" : "paused")} disabled={busy}>
              {paused ? "Resume" : "Pause"}
            </Button>
          </div>
          <div className="grid justify-items-start gap-2 border-t border-border pt-4">
            <p className="text-sm">Turn it off for good, and nobody can turn it on again here. They would need a new key.</p>
            <Button variant="destructive" onClick={() => void change("off")} disabled={busy}>
              Turn off for good
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
