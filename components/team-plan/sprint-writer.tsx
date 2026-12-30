"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { toast } from "@/components/ui/sonner";

import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_SPRINT_TEXT, SPRINT_PARTS, type SprintPart, type Written } from "@/lib/team-plan/sprint";

type Desk = { teamId: string; sprint: number; standIn: boolean; /** They're the TPM, or do it for them. */ writes: boolean; typed: Record<SprintPart, Typed | null>; type: (part: SprintPart, typed: Typed | null) => void };
/** What someone typed, and when what it started from was written. */
type Typed = { text: Record<string, string>; seen: string | null; /** It's saved, and the page doesn't have it yet. */ saved?: true };
const NOTHING = { plan: null, retro: null };
const DeskContext = createContext<Desk>({ teamId: "", sprint: 0, standIn: false, writes: false, typed: NOTHING, type: () => {} });

const textOf = (part: SprintPart, written: Written | null) => Object.fromEntries(SPRINT_PARTS[part].map(({ id }) => [id, written?.text[id] ?? ""]));
const isNewer = (typed: Typed, written: Written | null) => typed.seen !== (written?.at ?? null);
/** What's typed, unless what's saved says the same by now. */
function stillTyped(part: SprintPart, typed: Typed | null, written: Written | null): Typed | null {
  if (!typed || (typed.saved && isNewer(typed, written))) return null;
  const saved = textOf(part, written);
  return SPRINT_PARTS[part].every(({ id }) => typed.text[id]!.trim() === saved[id]) ? null : typed;
}

/** Says who runs the sprint, and lets someone else do it when the TPM isn't there. */
export function SprintDesk({ teamId, sprint, tpm, written, children }: { teamId: string; sprint: number; tpm: { name: string; you: boolean } | null; written: Record<SprintPart, Written | null>; children: ReactNode }) {
  const [standIn, setStandIn] = useState(false);
  const [all, setAll] = useState<Desk["typed"]>(NOTHING);
  const writes = tpm === null || tpm.you || standIn;
  const typed = { plan: stillTyped("plan", all.plan, written.plan), retro: stillTyped("retro", all.retro, written.retro) };
  useAskBeforeLeaving(() => [typed.plan, typed.retro].some((one) => one && !one.saved), "What you typed about this sprint isn't saved yet, and leaving loses it. Leave anyway?");
  return (
    <DeskContext.Provider value={{ teamId, sprint, standIn, writes, typed, type: (part, next) => setAll((now) => ({ ...now, [part]: next })) }}>
      <div className="grid gap-2">
        <p>{tpm === null ? `Nobody is TPM of Sprint ${sprint}, so anyone on the team can write here.` : tpm.you ? `You're the TPM of Sprint ${sprint}. Go through this with your team.` : standIn ? `You're doing this for ${tpm.name}. Your name is next to what you write.` : `${tpm.name} is the TPM of Sprint ${sprint}, and leads this.`}</p>
        {!writes && (
          <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setStandIn(true)}>
            The TPM isn&apos;t here, I&apos;ll do it
          </Button>
        )}
      </div>
      {children}
    </DeskContext.Provider>
  );
}

/** Sends something about the sprint, and says how it went. */
async function send(address: string, method: "PUT" | "POST", body: object, done: string): Promise<"done" | "stale" | null> {
  try {
    const response = await fetch(address, { method, signal: AbortSignal.timeout(10_000), headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    if (response.ok) {
      toast.success(done);
      return "done";
    }
    const answer = (await response.json().catch(() => null)) as { message?: string } | null;
    toast.error("Nothing was saved", { description: answer?.message ?? "Try again in a moment." });
    return response.status === 409 ? "stale" : null;
  } catch {
    toast.error("We couldn't tell if that was saved", { description: "Check your connection, then try again." });
    return null;
  }
}

/** What's written down, for someone who only reads it. */
export function SprintRead({ part, written }: { part: SprintPart; written: Written | null }) {
  if (!written) return <p className="text-muted-foreground">Not filled in</p>;
  return (
    <div className="grid gap-3">
      <dl className="grid gap-3">
        {SPRINT_PARTS[part].filter(({ id }) => written.text[id]).map(({ id, name }) => (
          <div key={id} className="grid gap-0.5">
            <dt className="font-medium">{name}</dt>
            <dd className="min-w-0 break-words whitespace-pre-wrap">{written.text[id]}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted-foreground">{written.by ?? "Someone on the team"} wrote this</p>
    </div>
  );
}

const NAMES = { plan: "plan", retro: "retro" } as const;

function Form({ part, written, open }: { part: SprintPart; written: Written | null; open: boolean }) {
  const { teamId, sprint, standIn, typed, type } = useContext(DeskContext);
  const router = useRouter();
  const id = useId();
  const boxes = SPRINT_PARTS[part];
  const [saving, setSaving] = useState(false);
  const mine = typed[part];
  const text = mine?.text ?? textOf(part, written);
  const newer = mine !== null && isNewer(mine, written);

  async function save() {
    if (!mine) return;
    setSaving(true);
    const went = await send("/api/me/team-sprint", "PUT", { teamId, sprint, part, text, seen: mine.seen, standIn }, boxes.every((box) => text[box.id]!.trim() === "") ? `The ${NAMES[part]} is empty now` : "Saved");
    if (went === "done") type(part, { ...mine, saved: true });
    // The sprint can be closed by now, and the page would open the next one, without what's typed here. The address keeps this one open.
    if (went === "stale") window.history.replaceState(window.history.state, "", `/me/team/plan?by=sprint&sprint=${sprint}`);
    // Without an answer or signed out, a new page would take what's typed along.
    if (went !== null) router.refresh();
    setSaving(false);
  }

  return (
    <form
      aria-label={`${part === "plan" ? "Plan" : "Retro"} of Sprint ${sprint}`}
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {!open && <p role="alert" className="font-medium">What you typed isn&apos;t saved, and it can&apos;t be anymore. Copy it from here if you need it.</p>}
      {boxes.map((box) => (
        <div key={box.id} className="grid gap-1.5">
          <Label htmlFor={`${id}-${box.id}`}>{box.name}</Label>
          <Textarea id={`${id}-${box.id}`} aria-describedby={`${id}-${box.id}-hint`} rows={2} maxLength={MAX_SPRINT_TEXT} value={text[box.id]} readOnly={saving || !open} onChange={(event) => type(part, { seen: mine ? mine.seen : (written?.at ?? null), text: { ...text, [box.id]: event.target.value } })} />
          <p id={`${id}-${box.id}-hint`} className="text-sm text-muted-foreground">{box.hint}</p>
        </div>
      ))}
      {newer || !open ? (
        <div className="grid gap-3 rounded-md border border-border bg-muted p-3">
          {newer && <p role="alert" className="text-sm font-medium">{written ? `${written.by ?? "Someone on the team"} saved this ${NAMES[part]} while you were typing. It says now:` : `Someone emptied this ${NAMES[part]} while you were typing.`}</p>}
          {written && <SprintRead part={part} written={written} />}
          <div className="flex flex-wrap gap-2">
            {open && <Button type="button" size="sm" variant="outline" onClick={() => type(part, { text, seen: written?.at ?? null })}>Keep what I typed</Button>}
            <Button type="button" size="sm" variant="ghost" onClick={() => type(part, null)}>{written && open ? "Use the new one" : "Drop what I typed"}</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button type="submit" size="sm" disabled={!mine || mine.saved || saving}>Save the {NAMES[part]}</Button>
          {written && <p className="text-sm text-muted-foreground">{written.by ?? "Someone on the team"} wrote this</p>}
        </div>
      )}
    </form>
  );
}

/** The boxes, for whoever runs the sprint while it can still change, and what's in them for everyone else. What someone typed stays until they drop it. */
export function SprintText({ part, written, open }: { part: SprintPart; written: Written | null; open: boolean }) {
  const { writes, typed } = useContext(DeskContext);
  const unsaved = typed[part] !== null && !typed[part].saved;
  return (open && writes) || unsaved ? <Form part={part} written={written} open={open} /> : <SprintRead part={part} written={written} />;
}

/** Closes the sprint, after a question that says what stops. */
export function CloseSprint({ before }: { before: string[] }) {
  const { teamId, sprint, standIn, writes, typed } = useContext(DeskContext);
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!writes) return null;
  // Closing locks both, so what's typed would be lost.
  const first = (["retro", "plan"] as const).find((part) => typed[part] && !typed[part].saved);

  async function close() {
    setBusy(true);
    if (await send("/api/me/team-sprint", "POST", { teamId, sprint, standIn }, `Sprint ${sprint} is closed`)) {
      setAsking(false);
      router.refresh();
    }
    setBusy(false);
  }

  return (
    <>
      <Button type="button" className="w-fit" onClick={() => setAsking(true)}>Close Sprint {sprint}</Button>
      <Dialog open={asking} onOpenChange={(next) => !busy && setAsking(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{first ? `Save the ${first} first` : `Close Sprint ${sprint}?`}</DialogTitle>
            <DialogDescription>{first ? `What you typed in the ${first} isn't saved yet, and it can't change once the sprint is closed.` : "Its plan, retro and standup notes can't change after that. Only CTP staff can open it again."}</DialogDescription>
          </DialogHeader>
          {!first && before.length > 0 && <ul className="list-disc pl-5">{before.map((one) => <li key={one}>{one}</li>)}</ul>}
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setAsking(false)} disabled={busy}>Go back</Button>
            {!first && <Button onClick={() => void close()} disabled={busy}>{busy ? "Closing..." : "Close it"}</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** For the staff of the track. */
export function ReopenSprint({ teamId, sprint }: { teamId: string; sprint: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function reopen() {
    setBusy(true);
    await send("/api/admin/teams/reopen-sprint", "POST", { teamId, sprint }, `Sprint ${sprint} is open again`);
    router.refresh();
    setBusy(false);
  }
  return (
    <div className="grid gap-1.5">
      <Button type="button" variant="outline" size="sm" className="w-fit" disabled={busy} onClick={() => void reopen()}>Open Sprint {sprint} again</Button>
      <p className="text-sm text-muted-foreground">Then the team can change its retro and standup notes, and close it again. The audit log keeps who did this.</p>
    </div>
  );
}
