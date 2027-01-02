"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { AdvancementCard, READING } from "@/components/advancement/card";
import { HelpIcon } from "@/components/ctp/help-icon";
import { toast } from "@/components/ui/sonner";

import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { MAX_SPRINT_TEXT, RETRO_EMPTY, SPRINT_PARTS, type SprintPart, type Written } from "@/lib/team-plan/sprint";

import { sendSprint } from "./send";

type Desk = { teamId: string; sprint: number; standIn: boolean; /** They're the TPM, or do it for them. */ writes: boolean; typed: Record<SprintPart, Typed | null>; type: (part: SprintPart, typed: Typed | null) => void; /** All that's in the boxes, also when it's only a space more than what's saved. */ inBoxes: Desk["typed"]; /** This is saved now. Anything typed since stays as it is. */ keepSaved: (part: SprintPart, sent: Typed) => void };
/** What someone typed, and when what it started from was written. */
type Typed = { text: Record<string, string>; seen: string | null; /** It's saved, and the page doesn't have it yet. */ saved?: true };
const NOTHING = { plan: null, retro: null };
const DeskContext = createContext<Desk>({ teamId: "", sprint: 0, standIn: false, writes: false, typed: NOTHING, inBoxes: NOTHING, type: () => {}, keepSaved: () => {} });

const textOf = (part: SprintPart, written: Written | null) => Object.fromEntries(SPRINT_PARTS[part].map(({ id }) => [id, written?.text[id] ?? ""]));
const isNewer = (typed: Typed, written: Written | null) => typed.seen !== (written?.at ?? null);
/** What's typed, unless what's saved says the same by now. */
function stillTyped(part: SprintPart, typed: Typed | null, written: Written | null): Typed | null {
  if (!typed || (typed.saved && isNewer(typed, written))) return null;
  const saved = textOf(part, written);
  return SPRINT_PARTS[part].every(({ id }) => typed.text[id]!.trim() === saved[id]) ? null : typed;
}

/** Keeps the sprint on the page in the address. Once someone finishes it, the page would open the next one, and what's typed about this one would be gone. */
export function KeepSprint({ sprint }: { sprint: number }) {
  useEffect(() => {
    const { pathname, search } = window.location;
    if (!/^\/me\/team(\/(standup|finish|plan(\/(roles|start))?))?$/.test(pathname) || /[?&]sprint=/.test(search)) return;
    const query = new URLSearchParams(search);
    query.set("sprint", String(sprint));
    window.history.replaceState(window.history.state, "", `${pathname}?${query}`);
    // Each time, because a tab or another team can open the same sprint without it.
  });
  return null;
}

const StandInContext = createContext<[ReadonlySet<string>, (key: string) => void] | null>(null);
/** Around the pages of a plan: who does it for the TPM on one still does on the next. */
export function StandInForPlan({ children }: { children: ReactNode }) {
  const [all, setAll] = useState<ReadonlySet<string>>(new Set());
  return <StandInContext.Provider value={[all, (key) => setAll((now) => new Set(now).add(key))]}>{children}</StandInContext.Provider>;
}

/** Says who runs the sprint, and lets someone else do it when the TPM isn't there. */
export function SprintDesk({ teamId, sprint, tpm, written, open, finished, children }: { teamId: string; sprint: number; tpm: { name: string; you: boolean } | null; written: Record<SprintPart, Written | null>; /** What can still change. */ open: Record<SprintPart, boolean>; finished: boolean; children: ReactNode }) {
  const [here, setHere] = useState(false);
  const plan = useContext(StandInContext);
  const key = `${teamId} ${sprint}`;
  const standIn = here || (plan?.[0].has(key) ?? false);
  const line = useRef<HTMLParagraphElement>(null);
  // The button goes away, and the keyboard's place with it.
  const setStandIn = () => { setHere(true); plan?.[1](key); line.current?.focus(); };
  const [all, setAll] = useState<Desk["typed"]>(NOTHING);
  const writes = tpm === null || tpm.you || standIn;
  const typed = { plan: stillTyped("plan", all.plan, written.plan), retro: stillTyped("retro", all.retro, written.retro) };
  const type: Desk["type"] = (part, next) => setAll((now) => ({ ...now, [part]: next }));
  const keepSaved: Desk["keepSaved"] = (part, sent) => setAll((now) => (now[part] === sent ? { ...now, [part]: { ...sent, saved: true } } : now));
  const unsaved = (["plan", "retro"] as const).filter((part) => typed[part] && !typed[part].saved);
  useAskBeforeLeaving(() => unsaved.length > 0, "What you typed about this sprint isn't saved yet, and leaving loses it. Leave anyway?");
  const tooLate = unsaved.filter((part) => finished || !open[part]).map((part) => <TooLate key={part} part={part} text={typed[part]!.text} onDrop={() => type(part, null)} />);
  return (
    <DeskContext.Provider value={{ teamId, sprint, standIn, writes, typed, inBoxes: all, type, keepSaved }}>
      {unsaved.length > 0 && <span hidden data-unsaved-sprint="" />}
      {tooLate}
      {!finished && <div className="grid gap-2">
        <p ref={line} tabIndex={-1} className="outline-none">{tpm === null ? `Nobody is TPM of Sprint ${sprint}, so anyone on the team can write here.` : tpm.you ? `You're the TPM of Sprint ${sprint}. Go through this with your team.` : standIn ? `You're doing this for ${tpm.name}. Your name is next to what you write.` : `${tpm.name} is the TPM of Sprint ${sprint}, and leads this.`}</p>
        {!writes && (
          <Button type="button" variant="outline" size="sm" className="w-fit" onClick={setStandIn}>
            The TPM isn&apos;t here, I&apos;ll do it
          </Button>
        )}
      </div>}
      {children}
    </DeskContext.Provider>
  );
}

/** What the keyboard was on is gone, or it can't be pressed anymore. */
const lostPlace = () => document.activeElement === document.body || (document.activeElement?.matches(":disabled") ?? false);

/** What someone typed until it was too late to save it, to copy. */
function TooLate({ part, text, onDrop }: { part: SprintPart; text: Record<string, string>; onDrop: () => void }) {
  const line = useRef<HTMLParagraphElement>(null);
  // The boxes are gone by now, and the keyboard's place with them.
  useEffect(() => { if (lostPlace()) line.current?.focus(); }, []);
  return (
    <section aria-label={`What you typed in the ${part}`} className="grid gap-3 rounded-lg border border-border bg-muted p-4">
      <p ref={line} tabIndex={-1} role="alert" className="font-medium outline-none">What you typed in the {part} isn&apos;t saved, and it can&apos;t be anymore. Copy it from here if you need it.</p>
      <Said part={part} text={text} />
      <Button type="button" size="sm" variant="outline" className="w-fit" onClick={onDrop}>Drop what I typed</Button>
    </section>
  );
}

/** `stale`: someone changed it meanwhile, or it can't change anymore. Null when it didn't get there, they're signed out, or it was refused for another reason. */
type Went = "done" | "stale" | null;

/** Sends something about the sprint, and says when it didn't work. */
async function send(address: string, method: "PUT" | "POST", body: object, done?: string, refused?: string): Promise<Went> {
  const problem = await sendSprint(method, body, address, refused);
  if (problem) toast.error(problem.title, { description: problem.description });
  else if (done) toast.success(done);
  return problem ? (problem.stale ? "stale" : null) : "done";
}

/** Shows the sprint as it is now, without losing what's typed. */
function useShowAgain() {
  const router = useRouter();
  const { sprint } = useContext(DeskContext);
  return (went: Went) => {
    // Without an answer or signed out, a new page would take what's typed along.
    if (went === null) return;
    // The sprint can be finished by now, and the page would open the next one. The address keeps this one open.
    if (went === "stale") {
      // The class they're writing standup notes for stays picked too, and so does the team.
      const query = new URLSearchParams(window.location.search);
      const kept = ["week", "team"].flatMap((name) => { const value = query.get(name); return value ? [[name, value]] : []; });
      const page = /^\/me\/team\/(plan|finish)/.test(window.location.pathname) ? window.location.pathname : "/me/team";
      window.history.replaceState(window.history.state, "", `${page}?${new URLSearchParams([["sprint", String(sprint)], ...kept])}`);
    }
    router.refresh();
  };
}

const Said = ({ part, text }: { part: SprintPart; text: Record<string, string> }) => (
  <dl className="grid gap-3">
    {SPRINT_PARTS[part].filter(({ id }) => text[id]).map(({ id, name }) => (
      <div key={id} className="grid gap-0.5">
        <dt className="font-medium">{name}</dt>
        <dd className="min-w-0 break-words whitespace-pre-wrap">{text[id]}</dd>
      </div>
    ))}
  </dl>
);

/** What's written down, for someone who only reads it. */
export function SprintRead({ part, written }: { part: SprintPart; written: Written | null }) {
  if (!written) return <p className="text-muted-foreground">Not filled in</p>;
  return (
    <div className="grid gap-3">
      <Said part={part} text={written.text} />
      <p className="text-sm text-muted-foreground">{written.by ?? "Someone on the team"} wrote this</p>
    </div>
  );
}

/** What's typed in the boxes of one part, and saving it. `only` is the one box that the page has. */
function useBoxes(part: SprintPart, written: Written | null, only?: string) {
  const { teamId, sprint, standIn, typed, inBoxes, type, keepSaved } = useContext(DeskContext);
  const mine = typed[part];
  const same = inBoxes[part];
  // A space at the end is nothing to save, and it has to stay for the next word.
  const text = mine?.text ?? (same && !isNewer(same, written) ? same.text : textOf(part, written));
  const save = async () => {
    const went = await send("/api/me/team-sprint", "PUT", { teamId, sprint, part, text, seen: mine ? mine.seen : (written?.at ?? null), standIn });
    if (went === "done" && mine) keepSaved(part, mine);
    return went;
  };
  return {
    text,
    changed: mine !== null && !mine.saved,
    /** Someone saved or emptied it since this was typed. */
    newer: mine !== null && isNewer(mine, written),
    setText: (next: Record<string, string>) => type(part, { seen: mine ? mine.seen : (written?.at ?? null), text: next }),
    // What someone else wrote in a box that isn't on this page stays.
    keep: () => type(part, { text: only === undefined ? text : { ...textOf(part, written), [only]: text[only]! }, seen: written?.at ?? null }),
    drop: () => type(part, null),
    save,
  };
}
type Boxed = ReturnType<typeof useBoxes>;

/** Someone saved it while this was typed. It says what, and asks which one stays. */
function Meanwhile({ part, boxes: { newer, keep, drop }, written }: { part: SprintPart; boxes: Boxed; written: Written | null }) {
  const line = useRef<HTMLParagraphElement>(null);
  // Save can't be pressed until they picked, and the keyboard's place goes with it.
  useEffect(() => { if (newer && lostPlace()) line.current?.focus(); }, [newer]);
  /** These buttons go away, so it goes on in the box. */
  const pick = (which: () => void) => (event: MouseEvent<HTMLButtonElement>) => { event.currentTarget.form?.querySelector("textarea")?.focus(); which(); };
  if (!newer) return written && <p className="text-sm text-muted-foreground">{written.by ?? "Someone on the team"} wrote this</p>;
  return (
    <div className="grid gap-3 rounded-md border border-border bg-muted p-3">
      <p ref={line} tabIndex={-1} role="alert" className="text-sm font-medium outline-none">{written ? `${written.by ?? "Someone on the team"} saved this ${part} while you were typing. It says now:` : `Someone emptied this ${part} while you were typing.`}</p>
      {written && <Said part={part} text={written.text} />}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={pick(keep)}>Keep what I typed</Button>
        <Button type="button" size="sm" variant="ghost" onClick={pick(drop)}>{written ? "Use the new one" : "Drop what I typed"}</Button>
      </div>
    </div>
  );
}

function Boxes({ part, boxes, busy, written }: { part: SprintPart; boxes: Boxed; busy: boolean; written: Written | null }) {
  const id = useId();
  const { text, setText } = boxes;
  return (
    <>
      {SPRINT_PARTS[part].map((box) => (
        <div key={box.id} className="grid gap-1.5">
          <Label htmlFor={`${id}-${box.id}`}>{box.name}</Label>
          <Textarea id={`${id}-${box.id}`} aria-describedby={`${id}-${box.id}-hint`} rows={2} maxLength={MAX_SPRINT_TEXT} value={text[box.id]} readOnly={busy} onChange={(event) => setText({ ...text, [box.id]: event.target.value })} />
          <p id={`${id}-${box.id}-hint`} className="text-sm text-muted-foreground">{box.hint}</p>
        </div>
      ))}
      <Meanwhile part={part} boxes={boxes} written={written} />
    </>
  );
}

type StepProps = {
  written: Written | null;
  /** The one box of the plan on this page. Saving keeps the others as they are. */
  box: "goal" | "away" | "waitsOn";
  /** In the card, above the box. */
  above?: ReactNode;
  /** The cards of the page above and below it. */
  before?: ReactNode;
  after?: ReactNode;
  /** Where to go once it's saved. Without it, the button only saves. */
  next?: { href: string; text: string };
  back?: { href: string; text: string };
  /** Next to the button. */
  note?: string;
  /** Asked once the plan is saved. True keeps them on the page, for something that comes first. */
  waits?: () => boolean;
  /** Something above has the buttons that go on. This one is back as soon as something is typed. */
  hold?: boolean;
};

/** One page of the plan: a box with the cards around it. Whoever runs the sprint writes in it, and everyone else reads it. */
export function PlanStep(props: StepProps) {
  const { writes, typed } = useContext(DeskContext);
  if (writes || (typed.plan && !typed.plan.saved)) return <PlanForm {...props} />;
  const { written, box, above, before, after, next, back, note, waits, hold } = props;
  const said = written?.text[box];
  return (
    <>
      {before}
      <BoxCard box={box}>
        {above}
        {said ? <p className="break-words whitespace-pre-wrap">{said}</p> : <p className="text-muted-foreground">Not filled in</p>}
        {said && <p className="text-sm text-muted-foreground">{written.by ?? "Someone on the team"} wrote this</p>}
      </BoxCard>
      {after}
      {next && !hold && (
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild variant="outline"><Link href={next.href} onClick={(event) => { if (!event.metaKey && !event.ctrlKey && waits?.()) event.preventDefault(); }}>Go on to {next.text}</Link></Button>
          {back && <Button asChild variant="ghost"><Link href={back.href}>Back to {back.text}</Link></Button>}
          {note && <p className="text-sm text-muted-foreground">{note}</p>}
        </div>
      )}
    </>
  );
}

/** Something is typed in the plan, and it isn't saved. */
export const useUnsavedPlan = () => { const { plan } = useContext(DeskContext).typed; return plan !== null && !plan.saved; };

const boxOf = (box: StepProps["box"]) => SPRINT_PARTS.plan.find(({ id }) => id === box)!;
const BoxCard = ({ box, children }: { box: StepProps["box"]; children: ReactNode }) => <AdvancementCard id={`plan-${box}`} title={boxOf(box).name}>{children}</AdvancementCard>;

function PlanForm({ written, box, above, before, after, next, back, note, waits, hold }: StepProps) {
  const { teamId, sprint, standIn } = useContext(DeskContext);
  const showAgain = useShowAgain();
  const router = useRouter();
  const id = useId();
  const boxes = useBoxes("plan", written, box);
  const [busy, setBusy] = useState(false);

  async function run(starts: boolean) {
    if (busy) return;
    setBusy(true);
    const saved: Went = boxes.changed ? await boxes.save() : "done";
    let went: Went = saved;
    if (went === "done" && starts) went = await send("/api/me/team-sprint", "POST", { teamId, sprint, standIn, step: "start" }, `Sprint ${sprint} is on`, boxes.changed ? "The plan is saved, and the sprint didn't start" : "The sprint didn't start");
    else if (went === "done" && (boxes.changed || !next)) toast.success("The plan is saved");
    setBusy(false);
    if (went === "done" && !starts && waits?.()) return showAgain(boxes.changed ? "done" : null);
    const to = went !== "done" ? undefined : starts ? `/me/team?${new URLSearchParams({ sprint: String(sprint), team: teamId })}` : next?.href;
    if (to) return router.push(to);
    // The plan can be saved without the start. The page has to know, or the next save looks like someone else's came first.
    showAgain(went ?? (boxes.changed && saved === "done" ? "done" : null));
  }

  const { name, hint } = boxOf(box);
  const save = <Button type="submit" variant={next ? "default" : "outline"} disabled={boxes.newer || busy || (!next && !boxes.changed)}>{next ? `Save and go on to ${next.text}` : "Save the plan"}</Button>;
  return (
    <form
      aria-label={`Plan of Sprint ${sprint}`}
      data-wide=""
      className={cn("grid gap-8", READING)}
      onSubmit={(event) => {
        event.preventDefault();
        void run((event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === START);
      }}
    >
      {before}
      <BoxCard box={box}>
        {above}
        <div className="grid gap-1.5">
          <Label htmlFor={id} className="sr-only">{name}</Label>
          <Textarea id={id} aria-describedby={`${id}-hint`} rows={2} maxLength={MAX_SPRINT_TEXT} value={boxes.text[box]} readOnly={busy} onChange={(event) => boxes.setText({ ...boxes.text, [box]: event.target.value })} />
          <p id={`${id}-hint`} className="text-sm text-muted-foreground">{hint}</p>
        </div>
        <Meanwhile part="plan" boxes={boxes} written={written} />
        {!next && <div>{save}</div>}
      </BoxCard>
      {after}
      {next && !(hold && !boxes.changed) && (
        <div className="flex flex-wrap items-center gap-3">
          {save}
          {back && <Button asChild variant="ghost"><Link href={back.href}>Back to {back.text}</Link></Button>}
          {note && <p className="text-sm text-muted-foreground">{note}</p>}
        </div>
      )}
    </form>
  );
}

const START = "start";
/** For whoever runs the sprint, in the form of the plan: it saves what's typed first. */
export function StartButton({ disabled }: { disabled: boolean }) {
  const { writes } = useContext(DeskContext);
  return writes && <div className="flex items-center gap-1"><Button type="submit" value={START} disabled={disabled}>Start the sprint</Button><HelpIcon about="starting a sprint" /></div>;
}

const RetroCard = ({ children }: { children: ReactNode }) => <AdvancementCard id="retro" title="Retro">{children}</AdvancementCard>;
/** For the last sprint. Someone can have written one here before it moved to the homework. */
const RetroElsewhere = ({ written, week }: { written: Written | null; week: number }) => (
  <RetroCard>
    <p>This sprint&apos;s retro is in your Week {week} homework, in the end of semester survey.</p>
    {written && <SprintRead part="retro" written={written} />}
  </RetroCard>
);

/** What finishing locks. */
const locks = (hasRetro: boolean) => (hasRetro ? "the plan, the roles, the retro and the standup notes" : "the plan, the roles and the standup notes");

function Retro({ written, retroIn, before }: { written: Written | null; retroIn: number | null; before: string[] }) {
  const { teamId, sprint, standIn } = useContext(DeskContext);
  const showAgain = useShowAgain();
  const router = useRouter();
  const boxes = useBoxes("retro", written);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const finish = useRef<HTMLButtonElement>(null);
  // What they typed is saved with the same press, so that's what the question is about.
  const empties = SPRINT_PARTS.retro.every(({ id }) => boxes.text[id]!.trim() === "");
  const first = boxes.changed ? [...before.filter((one) => one !== RETRO_EMPTY), ...(empties ? [RETRO_EMPTY] : [])] : before;

  async function run(finishes: boolean) {
    setBusy(true);
    const saved: Went = finishes && !boxes.changed ? "done" : await boxes.save();
    const went: Went = saved === "done" && finishes ? await send("/api/me/team-sprint", "POST", { teamId, sprint, standIn, step: "finish", retro: boxes.text }, `Sprint ${sprint} is finished`, boxes.changed ? "The retro is saved, and the sprint isn't finished" : undefined) : saved;
    if (went === "done" && !finishes) toast.success("The retro is saved");
    setAsking(false);
    setBusy(false);
    if (went === "done" && finishes) return router.push(`/me/team?${new URLSearchParams({ sprint: String(sprint), team: teamId })}`);
    // The retro can be saved without the finish. The page has to know, or the next save looks like someone else's came first.
    showAgain(went ?? (finishes && boxes.changed && saved === "done" ? "done" : null));
  }

  return (
    <form
      aria-label={retroIn === null ? `Retro of Sprint ${sprint}` : `Finish Sprint ${sprint}`}
      data-wide=""
      className={cn("grid gap-8", READING)}
      onSubmit={(event) => {
        event.preventDefault();
        void run(false);
      }}
    >
      {retroIn === null ? (
        <RetroCard>
          <p>Look back with your team first. It&apos;s about how you work together, so leave names out.</p>
          <Boxes part="retro" boxes={boxes} busy={busy} written={written} />
        </RetroCard>
      ) : <RetroElsewhere written={written} week={retroIn} />}
      <div className="grid gap-2">
        <div className="flex flex-wrap gap-3">
          <Button ref={finish} type="button" disabled={busy} onClick={() => setAsking(true)}>Finish the sprint</Button>
          {retroIn === null && <Button type="submit" variant="outline" disabled={!boxes.changed || boxes.newer || busy}>Save the retro</Button>}
          <HelpIcon about="finishing a sprint" className="-ml-2" />
        </div>
        <p className="text-sm text-muted-foreground">It asks once more, and then locks {locks(retroIn === null)}.</p>
      </div>
      <Dialog open={asking} onOpenChange={(next) => !busy && setAsking(next)}>
        <DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); finish.current?.focus(); }}>
          <DialogHeader>
            <DialogTitle>{boxes.newer ? "Look at the retro first" : `Finish Sprint ${sprint}?`}</DialogTitle>
            <DialogDescription>{boxes.newer ? "Someone else saved the retro while you typed, and nothing can change once the sprint is finished." : `${boxes.changed ? "It saves the retro you typed, and then locks" : "It locks"} ${locks(retroIn === null)}. Only CTP staff can open it again. It changes nothing about homework, levels or badges.`}</DialogDescription>
          </DialogHeader>
          {!boxes.newer && first.length > 0 && <><p>Look at these first. None of them stops you.</p><ul className="list-disc pl-5">{first.map((one) => <li key={one}>{one}</li>)}</ul></>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => setAsking(false)} disabled={busy}>Go back</Button>
            {!boxes.newer && <Button type="button" onClick={() => void run(true)} disabled={busy}>{busy ? "Finishing…" : boxes.changed ? "Save, finish and lock it" : "Finish and lock it"}</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}

/** The last step: the retro, and then it locks. `retroIn` is the week whose homework has it, for a sprint without one here. */
export function FinishSprint({ written, retroIn, before }: { written: Written | null; retroIn: number | null; before: string[] }) {
  const { writes, typed } = useContext(DeskContext);
  if (writes || (typed.retro && !typed.retro.saved)) return <Retro written={written} retroIn={retroIn} before={before} />;
  return (
    <>
      {retroIn === null ? <RetroCard><SprintRead part="retro" written={written} /></RetroCard> : <RetroElsewhere written={written} week={retroIn} />}
      <p>The TPM finishes the sprint with the team. Someone else can when the TPM isn&apos;t here, with the button above.</p>
    </>
  );
}

/** For the staff of the track. */
export function ReopenSprint({ teamId, sprint, hasRetro }: { teamId: string; sprint: number; hasRetro: boolean }) {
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
      <p className="text-sm text-muted-foreground">Then the team can change its roles{hasRetro && ", retro"} and standup notes, and finish it again. The audit log keeps who did this.</p>
    </div>
  );
}
