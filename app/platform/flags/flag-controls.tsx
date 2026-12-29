"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { FlagTest } from "@/lib/experiments/flag-tests";
import { isForAll, rolloutInWords, type Rollout } from "@/lib/experiments/flag-rollout";
import { ROLES, type Role } from "@/lib/roles";

import { StartTest, StopTest } from "./test-controls";
import { WhoGetsIt } from "./who-gets-it";

const NO_ANSWER = "The platform didn't answer, so look at the flag before you try again.";

/** Null when it worked, and otherwise what went wrong. */
export async function send(method: "POST" | "PUT", body: object, to = "/api/admin/flags"): Promise<string | null> {
  const response = await fetch(to, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (response?.ok) return null;
  const answer = (await response?.json().catch(() => null)) as { message?: string } | null;
  return answer?.message ?? NO_ANSWER;
}

export const Problem = ({ children }: { children: string | null }) => (children ? <p role="alert" className="text-sm text-destructive">{children}</p> : null);

const TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
type Off = { /** When they pressed it. */ at: Date; /** The version that the page showed then. */ seen: string | undefined };
const OffHere = createContext<{ enabled: boolean; since: Date | null; setOff: (off: Off) => void }>({ enabled: false, since: null, setOff: () => {} });

/** Knows that they turned it off here, also until the page has loaded that. A newer rollout from someone else counts again. */
export function FlagState({ enabled, updatedAt, children }: { enabled: boolean; updatedAt: Date | null; children: ReactNode }) {
  const [off, setOff] = useState<Off | null>(null);
  const waits = off !== null && enabled && off.seen === updatedAt?.toISOString();
  const since = waits ? off.at : off !== null && !enabled ? updatedAt : null;
  return <OffHere value={{ enabled: enabled && !waits, since, setOff }}>{children}</OffHere>;
}
export function OnOrOff() {
  const { enabled } = useContext(OffHere);
  return <Badge variant={enabled ? "default" : "outline"}>{enabled ? "On" : "Off"}</Badge>;
}

/** Off in one press, for when something breaks. Turning it on asks for whom, and asks again before it's for everyone. */
export function FlagControls({ flag: { key, rollout, updatedAt, test } }: { flag: { key: string; rollout: Rollout; updatedAt: Date | null; test: FlagTest | null } }) {
  const router = useRouter();
  const { enabled, since, setOff } = useContext(OffHere);
  const seen = updatedAt?.toISOString() ?? null;
  const [busy, setBusy] = useState(false);
  /** Also what went wrong in a form that's gone, because the page shows a newer rollout now. */
  const [problem, setProblem] = useState<string | null>(null);
  const said = useRef<HTMLParagraphElement>(null);
  const isOff = since !== null;
  const pressed = useRef(false);
  // The button they pressed is gone then. When someone else turns it off, the focus stays where it is.
  useEffect(() => {
    if (!isOff || !pressed.current) return;
    pressed.current = false;
    said.current?.focus();
  }, [isOff]);
  async function turnOff() {
    if (busy) return;
    setBusy(true);
    const wrong = await send("PUT", { key, off: true });
    setProblem(wrong);
    pressed.current = wrong === null;
    if (wrong === null) setOff({ at: new Date(), seen: updatedAt?.toISOString() });
    setBusy(false);
    router.refresh();
  }
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        {enabled && (
          <Button variant="destructive" size="sm" aria-disabled={busy} className="aria-disabled:opacity-50" onClick={turnOff}>
            {busy ? "Turning off…" : "Turn off"}
            <span className="sr-only"> {key}</span>
          </Button>
        )}
        {test ? (
          <StopTest flag={key} test={test} />
        ) : (
          <>
            <ChangeRollout key={seen} flag={key} rollout={rollout} seen={seen} onProblem={setProblem} />
            <StartTest key={`test-${seen}`} flag={key} rollout={rollout} seen={seen} onProblem={setProblem} />
          </>
        )}
      </div>
      {since && <p ref={said} role="status" tabIndex={-1} className="text-sm outline-none">Off for everyone since {TIME.format(since)}</p>}
      <Problem>{problem}</Problem>
    </div>
  );
}

function ChangeRollout({ flag, rollout, seen, onProblem }: { flag: string; rollout: Rollout; seen: string | null; onProblem: (problem: string | null) => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [percent, setPercent] = useState(String(rollout.percent || 10));
  const [roles, setRoles] = useState<Role[]>(rollout.roles);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const next: Rollout = { enabled: true, percent: Number(percent), roles: ROLES.filter((role) => roles.includes(role)) };
  const fits = Number.isInteger(next.percent) && next.percent >= 1 && next.percent <= 100;
  const doIt = rollout.enabled ? "Save" : "Turn on";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (isForAll(next) && !isForAll(rollout) && !asking) return setAsking(true);
    setBusy(true);
    const wrong = await send("PUT", { key: flag, percent: next.percent, roles: next.roles, seen });
    setBusy(false);
    setAsking(false);
    setProblem(wrong);
    onProblem(wrong);
    if (wrong === null) setOpen(false);
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(to) => {
        if (busy) return;
        setAsking(false);
        setProblem(null);
        onProblem(null);
        setPercent(String(rollout.percent || 10));
        setRoles(rollout.roles);
        setOpen(to);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          {rollout.enabled ? "Change rollout" : "Turn on"}
          <span className="sr-only"> {flag}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{asking ? `Turn ${flag} on for everyone?` : `Who gets ${flag}`}</DialogTitle>
            <DialogDescription>{asking ? "Everyone gets it right away, also visitors who aren't signed in." : "It works right away. The same people keep it when you raise the share."}</DialogDescription>
          </DialogHeader>
          {!asking && (
            <>
              <WhoGetsIt percent={percent} setPercent={setPercent} roles={roles} setRoles={setRoles} busy={busy} />
              {fits && <p className="text-sm">After this: <strong className="font-medium">{rolloutInWords(next)}</strong></p>}
            </>
          )}
          <Problem>{problem}</Problem>
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => (asking ? setAsking(false) : setOpen(false))}>
              {asking ? "Back" : "Cancel"}
            </Button>
            <Button type="submit" disabled={busy || !fits}>
              {busy ? "Saving…" : asking ? "Turn on for everyone" : doIt}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
