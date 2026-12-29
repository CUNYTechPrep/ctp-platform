"use client";

import { CircleCheck } from "lucide-react";
import { useState } from "react";

import { ExcuseBox, type AskExcuse } from "@/components/homework/excuse-box";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Excuse } from "@/lib/homework/excuse-state";

export type TurnInView = {
  /** When it was turned in, in words. */
  turnedIn: string | null;
  /** The due date in words, or null when there isn't one. */
  due: string | null;
  pastDue: boolean;
  /** Something to tick off, with nothing to write. */
  tick: boolean;
  /** Their request to be excused, if they made one. */
  excuse: Excuse | null;
  /** They don't have to do it, so there's nothing to be excused from. */
  optional?: boolean;
  /** It has no due date. An instructor closes it. */
  quiz?: boolean;
};

/** Says what is wrong, or null when it's turned in. */
export type TurnIn = () => Promise<string | null>;

export function TurnInBox({ view, onTurnIn, onAskExcuse }: { view: TurnInView; onTurnIn: TurnIn; onAskExcuse: AskExcuse }) {
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { turnedIn, due, pastDue, tick, excuse, quiz = false, optional = false } = view;

  const excused = excuse?.status === "APPROVED";

  async function send() {
    setSending(true);
    setProblem(await onTurnIn());
    setSending(false);
    setConfirming(false);
  }

  if (turnedIn) {
    return (
      <p role="status" className="flex items-start gap-2">
        <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
        <span>
          Turned in {turnedIn}. {pastDue ? "It can't change anymore." : quiz ? "You can keep changing it until your instructor closes the quiz." : tick ? "" : due ? `You can keep changing it until ${due}, and your changes count.` : "You can keep changing it, and your changes count."}
        </span>
      </p>
    );
  }
  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <Button className="w-fit" disabled={sending} onClick={pastDue && !tick ? () => setConfirming(true) : send}>
          {sending ? "Turning in…" : tick ? "I did this" : "Turn in"}
        </Button>
        <p className="text-sm text-muted-foreground">{pastDue ? (excused ? "It won't be marked late, because you're excused." : "It's past due, so it'll be marked late.") : optional ? "This one is optional. It has no due date, and it's never late." : tick || !due ? "" : `You can keep changing it until ${due}.`}</p>
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        <Dialog open={confirming} onOpenChange={setConfirming}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{excused ? "Turn this in?" : "Turn this in late?"}</DialogTitle>
              <DialogDescription>{excused ? "You can't change it after this." : "It'll be marked late, and you can't change it after this."}</DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setConfirming(false)}>
                Keep working
              </Button>
              <Button onClick={send} disabled={sending}>
                Turn it in
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      {(!optional || excuse?.status === "ASKED") && <ExcuseBox excuse={excuse} onAsk={onAskExcuse} />}
    </div>
  );
}
