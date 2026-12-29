"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { toast } from "@/components/ui/sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_SPRINT_TEXT, SPRINT_PARTS, type SprintPart, type Written } from "@/lib/team-plan/sprint";

type Desk = { teamId: string; sprint: number; standIn: boolean; /** They're the TPM, or do it for them. */ writes: boolean };
const DeskContext = createContext<Desk>({ teamId: "", sprint: 0, standIn: false, writes: false });

/** Says who runs the sprint, and lets someone else do it when the TPM isn't there. */
export function SprintDesk({ teamId, sprint, tpm, children }: { teamId: string; sprint: number; tpm: { name: string; you: boolean } | null; children: ReactNode }) {
  const [standIn, setStandIn] = useState(false);
  const writes = tpm === null || tpm.you || standIn;
  return (
    <DeskContext.Provider value={{ teamId, sprint, standIn, writes }}>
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
async function send(address: string, method: "PUT" | "POST", body: object, done: string): Promise<boolean> {
  try {
    const response = await fetch(address, { method, headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    if (response.ok) {
      toast.success(done);
      return true;
    }
    const answer = (await response.json().catch(() => null)) as { message?: string } | null;
    toast.error("Nothing was saved", { description: answer?.message ?? "Try again in a moment." });
    return response.status === 409;
  } catch {
    toast.error("We couldn't tell if that was saved", { description: "Check your connection, then reload the page." });
    return false;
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

function Form({ part, written }: { part: SprintPart; written: Written | null }) {
  const { teamId, sprint, standIn } = useContext(DeskContext);
  const router = useRouter();
  const id = useId();
  const boxes = SPRINT_PARTS[part];
  const [text, setText] = useState<Record<string, string>>(() => Object.fromEntries(boxes.map((box) => [box.id, written?.text[box.id] ?? ""])));
  const [saving, setSaving] = useState(false);
  const same = boxes.every((box) => text[box.id]!.trim() === (written?.text[box.id] ?? ""));

  async function save() {
    setSaving(true);
    await send("/api/me/team-sprint", "PUT", { teamId, sprint, part, text, seen: written?.at ?? null, standIn }, boxes.every((box) => text[box.id]!.trim() === "") ? `The ${NAMES[part]} is empty now` : "Saved");
    router.refresh();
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
      {boxes.map((box) => (
        <div key={box.id} className="grid gap-1.5">
          <Label htmlFor={`${id}-${box.id}`}>{box.name}</Label>
          <Textarea id={`${id}-${box.id}`} aria-describedby={`${id}-${box.id}-hint`} rows={2} maxLength={MAX_SPRINT_TEXT} value={text[box.id]} onChange={(event) => setText({ ...text, [box.id]: event.target.value })} />
          <p id={`${id}-${box.id}-hint`} className="text-sm text-muted-foreground">{box.hint}</p>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button type="submit" size="sm" disabled={same || saving}>Save the {NAMES[part]}</Button>
        {written && <p className="text-sm text-muted-foreground">{written.by ?? "Someone on the team"} wrote this</p>}
      </div>
    </form>
  );
}

/** The boxes, for whoever runs the sprint while it can still change, and what's in them for everyone else. */
export function SprintText({ part, written, open }: { part: SprintPart; written: Written | null; open: boolean }) {
  const { writes } = useContext(DeskContext);
  return open && writes ? <Form key={written?.at ?? "new"} part={part} written={written} /> : <SprintRead part={part} written={written} />;
}

/** Closes the sprint, after a question that says what stops. */
export function CloseSprint({ before }: { before: string[] }) {
  const { teamId, sprint, standIn, writes } = useContext(DeskContext);
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!writes) return null;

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
            <DialogTitle>Close Sprint {sprint}?</DialogTitle>
            <DialogDescription>Its plan, retro and standup notes can&apos;t change after that. Only CTP staff can open it again.</DialogDescription>
          </DialogHeader>
          {before.length > 0 && <ul className="list-disc pl-5">{before.map((one) => <li key={one}>{one}</li>)}</ul>}
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setAsking(false)} disabled={busy}>Go back</Button>
            <Button onClick={() => void close()} disabled={busy}>{busy ? "Closing..." : "Close it"}</Button>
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
