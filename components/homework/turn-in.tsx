"use client";

import { CircleCheck } from "lucide-react";
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";

import { HelpIcon } from "@/components/ctp/help-icon";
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
  /** It's the entry of a week. */
  entry?: boolean;
};

/** Says what is wrong, or null when it's turned in. */
export type TurnIn = () => Promise<string | null>;

/** What the work on the page tells the bar above it. */
type Work = { turnIn: TurnIn; /** The numbers of the questions without an answer, like "2, 3". */ blanks: string };

type Turning = { view: TurnInView; /** Null while there's no work on the page to turn in: before it has loaded, and while they pick which copy to keep. */ work: Work | null; sending: boolean; problem: string | null; send: (work: Work) => Promise<void>; /** They pressed the button, and it isn't in yet. */ pressed: RefObject<boolean> };

const InBar = createContext<Turning | null>(null);
/** Apart from the rest, so the work isn't drawn again when the bar changes. */
const TellBar = createContext<((work: Work | null) => void) | null>(null);

/**
 * Around a page with work to turn in. The button is in the bar on top (TurnInButton) and what it says is under the title
 * (TurnInWords). The work is further down, and says with useTurnsIn how it's turned in. A page for someone who only looks has none of these.
 */
export function TurnInFrame({ view, children }: { view: TurnInView; children: ReactNode }) {
  const [work, setWork] = useState<Work | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const pressed = useRef(false);
  const turning = useMemo<Turning>(() => {
    async function send({ turnIn }: Work) {
      pressed.current = true;
      setSending(true);
      setProblem(await turnIn());
      setSending(false);
    }
    return { view, work, sending, problem, send, pressed };
  }, [view, work, sending, problem]);
  return (
    <TellBar value={setWork}>
      <InBar value={turning}>{children}</InBar>
    </TellBar>
  );
}

/** For the work on the page: the bar's button turns in what's here now. Nothing without a bar, or when `on` is false. */
export function useTurnsIn(turnIn: TurnIn, { on, blanks = [] }: { on: boolean; blanks?: number[] }) {
  const tell = useContext(TellBar);
  const newest = useRef(turnIn);
  useEffect(() => {
    newest.current = turnIn;
  });
  const open = blanks.join(", ");
  useEffect(() => {
    if (!on || !tell) return;
    tell({ turnIn: () => newest.current(), blanks: open });
    return () => tell(null);
  }, [on, tell, open]);
}

/** The bar's button, and the window that asks first when it's late. Nothing once it's turned in. */
export function TurnInButton() {
  const id = useId();
  const [confirming, setConfirming] = useState(false);
  const turning = useContext(InBar);
  if (!turning || turning.view.turnedIn) return null;
  const { view, work, sending, send } = turning;
  const { pastDue, tick, excuse, entry = false } = view;
  const excused = excuse?.status === "APPROVED";
  async function sendIt() {
    if (work) await send(work);
    setConfirming(false);
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {work?.blanks && (
        <p id={id} className="min-w-0 text-sm">
          No answer yet: {work.blanks}
        </p>
      )}
      <div className="flex items-center gap-1">
        <Button type="button" size="sm" disabled={sending || !work} aria-describedby={work?.blanks ? id : undefined} onClick={pastDue && !tick ? () => setConfirming(true) : () => void sendIt()}>
          {sending ? "Turning in…" : tick ? "I did this" : "Turn it in"}
        </Button>
        <HelpIcon about={entry ? "your weekly entry" : "turning in homework"} />
      </div>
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
            <Button onClick={() => void sendIt()} disabled={sending || !work}>
              Turn it in
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Before it's in. Empty when the bar says all there is. */
function whatHappens({ pastDue, tick, due, excuse, optional = false }: TurnInView): string {
  if (pastDue) return excuse?.status === "APPROVED" ? "It won't be marked late, because you're excused." : "It's past due, so it'll be marked late.";
  if (optional) return "This one is optional. It has no due date, and it's never late.";
  return tick || !due ? "" : `Once you turn it in, you can keep changing it until ${due}.`;
}

/** Under the title: when it was turned in and until when it can change, or what turning it in does, and what went wrong. */
export function TurnInWords() {
  const turning = useContext(InBar);
  const done = useRef<HTMLParagraphElement>(null);
  const turnedIn = turning?.view.turnedIn ?? null;
  const pressed = turning?.pressed;
  // The button they pressed is gone then, and a screen reader reads what has the focus.
  useEffect(() => {
    if (!turnedIn || !pressed?.current) return;
    pressed.current = false;
    if (document.activeElement === document.body) done.current?.focus();
  }, [turnedIn, pressed]);
  if (!turning) return null;
  const { view, problem } = turning;
  const { due, pastDue, tick, quiz = false } = view;
  if (turnedIn)
    return (
      <p ref={done} role="status" tabIndex={-1} className="flex items-start gap-2 outline-none">
        <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
        <span>
          Turned in {turnedIn}. {pastDue ? "It can't change anymore." : quiz ? "You can keep changing it until your instructor closes the quiz." : tick ? "" : due ? `You can keep changing it until ${due}, and your changes count.` : "You can keep changing it, and your changes count."}
        </span>
      </p>
    );
  const says = whatHappens(view);
  return (
    <>
      {says && <p className="text-sm text-muted-foreground">{says}</p>}
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </>
  );
}
