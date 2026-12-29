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

/** Sends something about the sprint, and says when it didn't work. */
async function send(address: string, method: "PUT" | "POST", body: object, done?: string): Promise<"done" | "not done"> {
  try {
    const response = await fetch(address, { method, headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    if (response.ok) {
      if (done) toast.success(done);
      return "done";
    }
    const answer = (await response.json().catch(() => null)) as { message?: string } | null;
    toast.error("Nothing was saved", { description: answer?.message ?? "Try again in a moment." });
    return "not done";
  } catch {
    toast.error("We couldn't tell if that was saved", { description: "Check your connection, then reload the page." });
    return "not done";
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

/** What's typed in the boxes of one part, and saving it. */
function useBoxes(part: SprintPart, written: Written | null) {
  const { teamId, sprint, standIn } = useContext(DeskContext);
  const [text, setText] = useState<Record<string, string>>(() => Object.fromEntries(SPRINT_PARTS[part].map(({ id }) => [id, written?.text[id] ?? ""])));
  const changed = SPRINT_PARTS[part].some(({ id }) => text[id]!.trim() !== (written?.text[id] ?? ""));
  useAskBeforeLeaving(() => changed, "What you typed isn't saved yet, and leaving loses it. Leave anyway?");
  return { text, setText, changed, save: () => send("/api/me/team-sprint", "PUT", { teamId, sprint, part, text, seen: written?.at ?? null, standIn }) };
}
type Typed = ReturnType<typeof useBoxes>;

function Boxes({ part, boxes: { text, setText }, written }: { part: SprintPart; boxes: Typed; written: Written | null }) {
  const id = useId();
  return (
    <>
      {SPRINT_PARTS[part].map((box) => (
        <div key={box.id} className="grid gap-1.5">
          <Label htmlFor={`${id}-${box.id}`}>{box.name}</Label>
          <Textarea id={`${id}-${box.id}`} aria-describedby={`${id}-${box.id}-hint`} rows={2} maxLength={MAX_SPRINT_TEXT} value={text[box.id]} onChange={(event) => setText({ ...text, [box.id]: event.target.value })} />
          <p id={`${id}-${box.id}-hint`} className="text-sm text-muted-foreground">{box.hint}</p>
        </div>
      ))}
      {written && <p className="text-sm text-muted-foreground">{written.by ?? "Someone on the team"} wrote this</p>}
    </>
  );
}

type PlanProps = { written: Written | null; start: boolean; /** Between the boxes and the buttons: the roles and the milestones. */ children?: ReactNode };

function PlanForm({ written, start, children }: PlanProps) {
  const { teamId, sprint, standIn } = useContext(DeskContext);
  const router = useRouter();
  const boxes = useBoxes("plan", written);
  const [busy, setBusy] = useState(false);

  async function run(starts: boolean) {
    setBusy(true);
    const saved = !boxes.changed || (await boxes.save()) === "done";
    if (saved && starts) await send("/api/me/team-sprint", "POST", { teamId, sprint, standIn, step: "start" }, `Sprint ${sprint} is on`);
    else if (saved) toast.success("The plan is saved");
    router.refresh();
    setBusy(false);
  }

  return (
    <form
      aria-label={`Plan of Sprint ${sprint}`}
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void run(false);
      }}
    >
      <Boxes part="plan" boxes={boxes} written={written} />
      {children}
      <div className="flex flex-wrap gap-3">
        {start && <Button type="button" disabled={busy} onClick={() => void run(true)}>Start the sprint</Button>}
        <Button type="submit" variant={start ? "outline" : "default"} disabled={!boxes.changed || busy}>Save the plan</Button>
      </div>
    </form>
  );
}

/** The boxes of the plan, for whoever runs the sprint, and what's in them for everyone else. `start` is for a sprint whose turn it is. */
export function SprintPlan({ written, start, children }: PlanProps) {
  const { writes } = useContext(DeskContext);
  return writes ? <PlanForm key={written?.at ?? "new"} written={written} start={start}>{children}</PlanForm> : <><SprintRead part="plan" written={written} />{children}</>;
}

function Retro({ written, before }: { written: Written | null; before: string[] }) {
  const { teamId, sprint, standIn } = useContext(DeskContext);
  const router = useRouter();
  const boxes = useBoxes("retro", written);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const typed = Object.values(boxes.text).some((text) => text.trim() !== "");
  // What's in the boxes is saved with the last step, so the list doesn't say that it's empty.
  const first = before.filter((one) => !typed || !one.startsWith("The retro is empty"));

  async function run(finishes: boolean) {
    setBusy(true);
    const saved = !boxes.changed || (await boxes.save()) === "done";
    if (saved && finishes) await send("/api/me/team-sprint", "POST", { teamId, sprint, standIn, step: "finish" }, `Sprint ${sprint} is finished`);
    else if (saved) toast.success("The retro is saved");
    setAsking(false);
    router.refresh();
    setBusy(false);
  }

  return (
    <form
      aria-label={`Retro of Sprint ${sprint}`}
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void run(false);
      }}
    >
      <p>Look back with your team first. It&apos;s about how you work together, so leave names out.</p>
      <Boxes part="retro" boxes={boxes} written={written} />
      <div className="flex flex-wrap gap-3">
        <Button type="button" disabled={busy} onClick={() => setAsking(true)}>Finish the sprint</Button>
        <Button type="submit" variant="outline" disabled={!boxes.changed || busy}>Save the retro</Button>
      </div>
      <Dialog open={asking} onOpenChange={(next) => !busy && setAsking(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Finish Sprint {sprint}?</DialogTitle>
            <DialogDescription>It locks the plan, the roles, the retro and the standup notes. Only CTP staff can open it again. It changes nothing about homework, levels or badges.</DialogDescription>
          </DialogHeader>
          {first.length > 0 && <><p>Look at these first. None of them stops you.</p><ul className="list-disc pl-5">{first.map((one) => <li key={one}>{one}</li>)}</ul></>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => setAsking(false)} disabled={busy}>Go back</Button>
            <Button type="button" onClick={() => void run(true)} disabled={busy}>{busy ? "Finishing…" : "Finish and lock it"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}

/** The last step: the retro, and then it locks. */
export function FinishSprint({ written, before }: { written: Written | null; before: string[] }) {
  const { writes } = useContext(DeskContext);
  return writes ? <Retro key={written?.at ?? "new"} written={written} before={before} /> : <><p>The TPM does this with the team. Someone else can when the TPM isn&apos;t here, with the button above.</p>{written && <SprintRead part="retro" written={written} />}</>;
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
      <p className="text-sm text-muted-foreground">Then the team can change its roles, retro and standup notes, and finish it again. The audit log keeps who did this.</p>
    </div>
  );
}
