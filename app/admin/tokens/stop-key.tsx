"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { WhyBox } from "@/components/ctp/why-box";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { saysWhy } from "@/lib/admin/audit-note";

import { AnswerNote } from "./answer-note";
import { sendChange, type Answer } from "./send-change";

type State = "active" | "paused" | "off";
const DONE: Record<State, string> = { active: "Resumed", paused: "Paused", off: "Turned off" };

/** Pauses, resumes or turns off a key. It works on every key, so the dialog says who would notice. Whatever stops it is asked once more. */
export function StopKey({ routerId, keyName, state, who }: { routerId: string; keyName: string; state?: "paused" | "off"; /** Their name when it's linked, or a team's site. */ who: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  /** What they picked, in the second step. */
  const [asking, setAsking] = useState<"paused" | "off" | null>(null);
  const [why, setWhy] = useState("");
  /** Why it can't work again: there isn't enough money for it. */
  const [answer, setAnswer] = useState<Answer | null>(null);
  if (state === "off") return null;

  async function change(next: State) {
    setBusy(true);
    setAnswer(null);
    const result = await sendChange("/api/admin/router-keys/state", { routerId, state: next, ...(next === "active" ? {} : { note: why }) }, { method: "POST" });
    setBusy(false);
    if (result.ok) {
      toast.success(DONE[next], { description: "It can take a minute until the key and this table follow." });
      setOpen(false);
    } else if (result.over.length > 0) setAnswer(result);
    else toast.error("Check the key", { description: result.message });
    router.refresh();
  }

  const paused = state === "paused";
  const uses = who ? `${who} uses it.` : "It isn't linked to anyone, so an app may be using it.";
  return (
    <Dialog open={open} onOpenChange={(next) => { if (busy) return; setAnswer(null); setAsking(null); setWhy(""); setOpen(next); }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          {paused ? "Resume" : "Stop"}
          <span className="sr-only"> key {keyName}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="grid-cols-1">
        {asking ? (
          <>
            <DialogHeader>
              <DialogTitle>{asking === "off" ? `Turn off key ${keyName} for good?` : `Pause key ${keyName}?`}</DialogTitle>
              <DialogDescription>
                {uses} {asking === "off" ? "Nobody can turn it on again here." : "It doesn't work until you resume it."}
              </DialogDescription>
            </DialogHeader>
            <WhyBox value={why} onChange={setWhy} needed={asking === "off"} disabled={busy} autoFocus />
            <DialogFooter className="gap-2">
              <Button variant="ghost" onClick={() => setAsking(null)} disabled={busy}>
                Back
              </Button>
              <Button variant={asking === "off" ? "destructive" : "default"} onClick={() => void change(asking)} disabled={busy || !saysWhy(why, asking === "off")}>
                {asking === "off" ? (busy ? "Turning off..." : "Turn off for good") : busy ? "Pausing..." : "Pause"}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{paused ? `Resume key ${keyName}?` : `Stop key ${keyName}?`}</DialogTitle>
              <DialogDescription>{uses} What it used stays in the numbers, whatever you pick.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-4">
              <AnswerNote answer={answer} />
              <div className="grid justify-items-start gap-2">
                <p className="text-sm">{paused ? "It works again, the way it did before." : "Pause it, and it doesn't work until you resume it."}</p>
                <Button onClick={() => (paused ? void change("active") : setAsking("paused"))} disabled={busy}>
                  {paused ? "Resume" : "Pause"}
                </Button>
              </div>
              <div className="grid justify-items-start gap-2 border-t border-border pt-4">
                <p className="text-sm">Turn it off for good, and nobody can turn it on again here. They would need a new key.</p>
                <Button variant="destructive" onClick={() => setAsking("off")} disabled={busy}>
                  Turn off for good
                </Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
