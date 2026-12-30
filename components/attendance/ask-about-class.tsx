"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { HelpIcon } from "@/components/ctp/help-icon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { classDay, type Mark } from "@/lib/attendance/marks";
import { MAX_REASON_CHARS } from "@/lib/homework/excuse-state";

/** Sends the reason, or takes the request back with null. Says what is wrong, or null when it worked. */
async function send(classId: string, openedBy: string, reason: string | null): Promise<string | null> {
  const response = await fetch(`/api/me/attendance/${encodeURIComponent(classId)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ openedBy, reason }) }).catch(() => null);
  if (response?.ok) return null;
  if (response?.status === 409 || response?.status === 401) return ((await response.json().catch(() => null)) as { message?: string } | null)?.message ?? "Reload the page and look again.";
  return "That wasn't sent. Try again in a moment.";
}

/** A fellow asks afterwards to be excused from a class they missed, or from having had their camera off. */
export function AskAboutClass({ classId, userId, startsAt, camera, ask }: { classId: string; userId: string; startsAt: Date; /** It's about the camera, and not about the class. */ camera: boolean; ask: Mark["ask"] }) {
  const id = useId();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<"sent" | "back" | null>(null);
  const answer = useRef<HTMLParagraphElement>(null);
  const waits = ask?.status === "ASKED";
  // A no that came just before they took it back is what counts.
  const said = done === "sent" ? "Your request is sent." : done === null ? "" : ask?.status === "DECLINED" ? "Your request wasn't approved." : "Your request is taken back.";
  const day = classDay(startsAt);
  // The button that was pressed is gone by then.
  useEffect(() => {
    if (said) answer.current?.focus();
  }, [said, waits]);

  async function go(what: string | null) {
    setBusy(true);
    const wrong = await send(classId, userId, what);
    setBusy(false);
    setProblem(wrong);
    if (wrong) return;
    setOpen(false);
    setReason("");
    setDone(what === null ? "back" : "sent");
    router.refresh();
  }
  const wentWrong = problem && (
    <p role="alert" className="text-sm text-destructive">
      {problem}
    </p>
  );

  const answered = said && (
    <p ref={answer} tabIndex={-1} role="status" className="font-medium outline-none">
      {said}
    </p>
  );

  if (waits)
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {answered}
        <span>{!said && "You asked to be excused. "} The TA of that class or an instructor answers.</span>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => void go(null)}>
          Take back my request<span className="sr-only"> for {day}</span>
        </Button>
        {wentWrong}
      </div>
    );
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {answered}
      {ask?.status === "DECLINED" && !said && <span>Your request wasn&apos;t approved.</span>}
      <div className="flex items-center gap-1">
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          setProblem(null);
        }}
      >
        <DialogTrigger asChild>
          <Button variant="outline" size="sm">
            {ask ? "Ask again" : "Ask to be excused"}
            <span className="sr-only"> for {day}</span>
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ask to be excused?</DialogTitle>
            <DialogDescription>
              {camera ? `Say why your camera was off on ${day}.` : `Say why you weren't in class on ${day}.`} The TAs of that class and your instructors can read it, and one line is enough. Leave out anything private.
              {!camera && " CTP's regular steps for missing a class still apply, so do those too."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor={id}>Your reason</Label>
            <Textarea id={id} rows={3} value={reason} maxLength={MAX_REASON_CHARS} onChange={(event) => setReason(event.target.value)} />
          </div>
          {wentWrong}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Not now
            </Button>
            <Button disabled={busy || !reason.trim()} onClick={() => void go(reason.trim())}>
              {busy ? "Sending…" : "Send my request"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <HelpIcon about="asking about a class" />
      </div>
    </div>
  );
}
