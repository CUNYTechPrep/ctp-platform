"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_REASON_CHARS, type Excuse } from "@/lib/homework/excuse-state";

/** Sends the reason, or takes the request back with null. Says what is wrong, or null when it worked. */
export type AskExcuse = (reason: string | null) => Promise<string | null>;

const STANDS: Record<Excuse["status"], string> = {
  ASKED: "You asked to be excused from this one. It's waiting for an answer from your TA or instructor. You can still turn it in.",
  APPROVED: "You're excused from this one. You can still turn it in if you want to.",
  DECLINED: "Your request to be excused wasn't approved. You can still turn this in, and late work counts.",
};

/** The same, when it can't be turned in anymore. */
const STANDS_CLOSED: Record<Excuse["status"], string> = {
  ASKED: "You asked to be excused from this one. It's waiting for an answer from your TA or instructor.",
  APPROVED: "You're excused from this one.",
  DECLINED: "Your request to be excused wasn't approved, and this one is closed. Talk to your TA or instructor.",
};

/** Late work doesn't count for a project pitch or vote, because nobody can send one after votes close. */
const DECLINED_UNTIL_VOTES_CLOSE = "Your request to be excused wasn't approved. You can still turn this in until votes close.";

/** The other choice beside turning it in: asking to be excused, with a reason. */
export function ExcuseBox({ excuse, closed = false, untilVotesClose = false, onAsk }: { excuse: Excuse | null; /** Nothing can be turned in anymore, also not late. */ closed?: boolean; /** Project pitches and votes. */ untilVotesClose?: boolean; onAsk: AskExcuse }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function send(what: string | null) {
    setBusy(true);
    const wrong = await onAsk(what);
    setBusy(false);
    setProblem(wrong);
    if (!wrong) setOpen(false);
  }
  const wentWrong = problem && (
    <p role="alert" className="text-sm text-destructive">
      {problem}
    </p>
  );

  return (
    <div className="grid justify-items-start gap-2">
      {excuse && <p role="status">{!closed && untilVotesClose && excuse.status === "DECLINED" ? DECLINED_UNTIL_VOTES_CLOSE : (closed ? STANDS_CLOSED : STANDS)[excuse.status]}</p>}
      {(!excuse || excuse.status === "DECLINED") && (
        <Dialog
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            setProblem(null);
          }}
        >
          <DialogTrigger asChild>
            <Button variant="outline">{excuse ? "Ask again" : "Ask to be excused"}</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Ask to be excused?</DialogTitle>
              <DialogDescription>Say why you can&apos;t do this one. Only your TA and your instructor read it, and one line is enough. You don&apos;t have to share private details.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor="reason">Your reason</Label>
              <Textarea id="reason" rows={3} value={reason} maxLength={MAX_REASON_CHARS} onChange={(event) => setReason(event.target.value)} />
            </div>
            {wentWrong}
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setOpen(false)}>
                Not now
              </Button>
              <Button disabled={busy || !reason.trim()} onClick={() => void send(reason.trim())}>
                {busy ? "Sending…" : "Send my request"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {excuse && (
        <Button variant="outline" size="sm" disabled={busy} onClick={() => void send(null)}>
          Take back my request
        </Button>
      )}
      {!open && wentWrong}
    </div>
  );
}
