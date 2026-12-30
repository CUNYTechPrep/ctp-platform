"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";

import { AskFirst } from "@/components/ctp/ask-first";
import { limitsFrom, TokenLimits, typedLimits } from "@/components/ctp/token-limits";
import { WhyBox } from "@/components/ctp/why-box";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "@/components/ui/sonner";
import { saysWhy } from "@/lib/admin/audit-note";
import type { StaffChange } from "@/lib/ai/brought-backends";

import { sendChange } from "../send-change";

const URL = "/api/admin/partner-backends";
type Without<Change> = Change extends unknown ? Omit<Change, "note"> : never;

/** One change to a partner's backend, after a question. */
export function AskChange({ name, title, body, doIt, doing, done, why, quiet = false, button = false, change }: { name: string; title: string; body: ReactNode; doIt: string; doing: string; done: string; why: "needed" | "optional"; /** Takes nothing away. */ quiet?: boolean; /** A bigger button than one in a list. */ button?: boolean; change: Without<StaffChange> }) {
  const router = useRouter();
  async function save(note: string) {
    const answer = await sendChange(URL, { ...change, ...(note.trim() ? { note } : {}) });
    if (answer.ok) toast.success(done);
    else toast.error(answer.message);
    router.refresh();
    return answer.ok;
  }
  return <AskFirst name={name} title={title} body={typeof body === "string" ? <p>{body}</p> : body} doIt={doIt} doing={doing} keep="Cancel" quiet={quiet} why={why} onYes={save} trigger={button ? <Button variant={quiet ? "default" : "outline"} size="sm">{doIt}<span className="sr-only"> {name}</span></Button> : undefined} />;
}

/** CTP's limits for a partner's backend. The partner's own are apart, and the lower one holds. */
export function SetLimits({ short, name, all, each, waits }: { short: string; name: string; all: number | null; each: number | null; /** It gets no models until someone saves its limits, also when they stay as they are. */ waits: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(() => typedLimits(all, each));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const limits = limitsFrom(typed);
  const same = !waits && limits !== null && limits.all === all && limits.key === each;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !limits || same || !saysWhy(note)) return;
    setBusy(true);
    setError(null);
    const answer = await sendChange(URL, { do: "limits", short, ...limits, note });
    setBusy(false);
    if (answer.ok) {
      toast.success(`The limits of ${name} are saved`);
      setOpen(false);
    } else setError(answer.message);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (busy) return; if (next) { setTyped(typedLimits(all, each)); setNote(""); setError(null); } setOpen(next); }}>
      <DialogTrigger asChild><Button variant="outline" size="sm">Set limits<span className="sr-only"> of {name}</span></Button></DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>CTP&apos;s limits for {name}</DialogTitle>
          <DialogDescription>In tokens a month. The partner has limits of their own, and the lower one holds.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void save(event)} noValidate className="grid gap-4">
          <TokenLimits typed={typed} onType={setTyped} busy={busy} />
          <WhyBox value={note} onChange={setNote} needed disabled={busy} />
          {error && <p role="alert" className="text-sm font-medium">{error}</p>}
          <DialogFooter><Button type="submit" disabled={busy || !limits || same || !saysWhy(note)}>{busy ? "Saving..." : "Save"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** For keys that should have stopped when someone left a project, and didn't. */
export function StopLost({ keys }: { keys: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function stop() {
    setBusy(true);
    const answer = await sendChange(`${URL}/lost`, {}, { method: "POST" });
    setBusy(false);
    if (answer.ok) toast.success("They're turned off");
    else toast.error(answer.message);
    router.refresh();
  }
  return (
    <div role="group" aria-label="Keys to turn off" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-4 text-sm">
      <p className="max-w-prose"><span className="font-medium">{keys === 1 ? "One key" : `${keys} keys`} should be off.</span> {keys === 1 ? "Its fellow isn't" : "Their fellows aren't"} on the partner&apos;s project anymore, or the backend is gone. The router didn&apos;t confirm it then.</p>
      <Button size="sm" onClick={() => void stop()} disabled={busy}>{busy ? "Turning off..." : keys === 1 ? "Turn it off" : "Turn them off"}</Button>
    </div>
  );
}
