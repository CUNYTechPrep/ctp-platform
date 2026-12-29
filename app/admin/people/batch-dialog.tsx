"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { AnswerNote } from "@/app/admin/tokens/answer-note";
import { WhyBox } from "@/components/ctp/why-box";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import type { BatchChoices, BatchPlan } from "@/lib/admin/batch-words";
import type { PeopleFilters } from "@/lib/admin/people-filters";
import type { Fit } from "@/lib/ai/backends";
import { MODELS } from "@/lib/ai/models";
import { TRACK_LABELS } from "@/lib/permissions";
import { ROLE_LABELS } from "@/lib/roles";
import { TERM_LABELS, TERMS } from "@/lib/semesters";
import { TEACHING_ROLES } from "@/lib/teaching";

import { ABOUT_MODELS, changesInWords, GiveModels, listsOf, type ModelChanges } from "../give-models";
import { selectClass } from "./select-class";

const URL = "/api/admin/people/batch";
/** The ones that were ticked, or everyone who matches. */
export type Picked = { ids: string[] } | { filters: PeopleFilters };
type What = "backend" | "models" | "track" | "team" | "teaching";
type Answer = { ok: true; people: BatchPlan[]; warnings: Fit[] } | { ok: false; message: string; over: Fit[]; people: BatchPlan[] };

async function send(body: unknown, check: boolean): Promise<Answer> {
  try {
    const response = await fetch(check ? `${URL}?check=1` : URL, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    const answer = (await response.json().catch(() => null)) as { message?: string; people?: BatchPlan[]; warnings?: Fit[]; over?: Fit[] } | null;
    if (response.ok && answer?.people) return { ok: true, people: answer.people, warnings: answer.warnings ?? [] };
    return { ok: false, message: answer?.message ?? (check ? "That didn't work. Try again in a moment." : "We couldn't tell if that worked. Reload the page to see how it is now."), over: answer?.over ?? [], people: answer?.people ?? [] };
  } catch {
    return { ok: false, message: check ? "We couldn't check this. Look at your connection, then try again." : "We couldn't tell if that worked. Check your connection, then reload the page.", over: [], people: [] };
  }
}

const USUAL = "usual";
const WORDS: Record<What, { button: string; title: string; about: string }> = {
  backend: { button: "Model backend", title: "Pick a model backend", about: "Everything their keys do on Claude then uses it. A team's key stays where it is, and a key that someone gets later can start on the usual ones." },
  models: { button: "Models", title: "Change which models they may use", about: ABOUT_MODELS },
  track: { button: "Track", title: "Put them in a track", about: "This is for one semester. The staff of the track they leave don't look after them there anymore. Their class, their team and their homework stay as they are." },
  team: { button: "Team", title: "Put them on a team", about: "A team they're on already stays. Only fellows in the team's track can be on it." },
  teaching: { button: "Teaching", title: "Change what they teach", about: "This opens nothing until they have a place in a section of the track. It ends with the semester. Whatever else they teach stays." },
};
/** These two write no note in the audit log for one person either. */
const NO_NOTE: readonly What[] = ["team", "teaching"];
const people = (count: number) => (count === 1 ? "1 person" : `${count} people`);

/** Who it's about, by name. A long list scrolls. */
function Names({ label, plans, line }: { label: string; plans: BatchPlan[]; line: (plan: BatchPlan) => string | null }) {
  const id = useId();
  if (plans.length === 0) return null;
  return (
    <div className="grid gap-2">
      <p id={id} className="text-sm font-medium">{label}</p>
      {/* It scrolls, so the keyboard has to get there. */}
      <div role="group" aria-labelledby={id} tabIndex={0} className="max-h-44 overflow-y-auto rounded-md border border-border outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <ul className="divide-y divide-border text-sm">
          {plans.map((plan) => (
            <li key={plan.id} className="px-3 py-1.5">
              <span className="font-medium">{plan.name}</span>
              {line(plan) && <span className="text-muted-foreground"> {line(plan)}</span>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Changes one thing for several people: pick it, look who changes and who doesn't, then save. */
export function BatchDialog({ what, picked, count, batch, onDone }: { what: What; picked: Picked; count: number; batch: BatchChoices; onDone: () => void }) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [to, setTo] = useState("");
  const [term, setTerm] = useState(batch.term);
  const [add, setAdd] = useState(true);
  const [models, setModels] = useState<ModelChanges>({});
  const [note, setNote] = useState("");
  /** What would happen. There from the second step on. */
  const [looked, setLooked] = useState<Answer | null>(null);
  /** What came of saving, when it isn't all good. */
  const [saved, setSaved] = useState<Answer | null>(null);

  const { button, title, about } = WORDS[what];
  const backends = batch.backends ?? [];
  const teaches = TEACHING_ROLES.flatMap((role) => batch.teaching.map((track) => ({ id: `${role} ${track}`, role, track, label: `${TRACK_LABELS[track]} ${role === "TA" ? ROLE_LABELS.TA : ROLE_LABELS.INSTRUCTOR.toLowerCase()}` })));
  const teaching = teaches.find((one) => one.id === to);
  const name = what === "teaching" ? teaching && `${add ? "" : "not "}${teaching.label.charAt(0).toLowerCase()}${teaching.label.slice(1)}${add ? "" : " anymore"}` : what === "models" ? changesInWords(models) : what === "backend" ? (to === USUAL ? "the usual ones" : backends.find((one) => one.id === to)?.name) : what === "track" ? batch.tracks.filter((track) => track === to).map((track) => `${TRACK_LABELS[track]}, ${TERM_LABELS[term].toLowerCase()}`)[0] : batch.teams.find((team) => team.id === to)?.name;
  const body = (who: Picked) => ({ what, people: who, ...(what === "models" ? listsOf(models) : what === "backend" ? { backend: to === USUAL ? null : to } : what === "track" ? { term, track: to } : what === "teaching" ? { role: teaching?.role, track: teaching?.track, add } : { teamId: to }) });
  const changes = looked?.people.filter(({ skip }) => skip === null) ?? [];
  const stays = looked?.people.filter(({ skip }) => skip !== null) ?? [];

  async function look(event: FormEvent) {
    event.preventDefault();
    if (busy || !name) return;
    setBusy(true);
    setLooked(await send(body(picked), true));
    setBusy(false);
  }

  async function save() {
    setBusy(true);
    const answer = await send({ ...body({ ids: changes.map((plan) => plan.id) }), ...(NO_NOTE.includes(what) ? {} : { note }) }, false);
    setBusy(false);
    const done = answer.ok ? answer.people.filter(({ skip }) => skip === null).length : 0;
    if (answer.ok && done === changes.length) {
      setOpen(false);
      toast.success(`${people(done)} changed: ${name}`, what === "backend" ? { description: "It can take a minute until every key follows." } : undefined);
      onDone();
    } else setSaved(answer);
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) {
          setTo("");
          setTerm(batch.term);
          setNote("");
          setModels({});
          setAdd(true);
        } else if (saved) onDone();
        setLooked(null);
        setSaved(null);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline" disabled={count === 0}>{button}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{about}</DialogDescription>
        </DialogHeader>
        {saved ? (
          <div role="status" className="grid gap-4">
            {saved.ok ? (
              <>
                <p className="text-sm font-medium">Changed {saved.people.filter(({ skip }) => skip === null).length} of {people(changes.length)}.</p>
                <Names label="Not changed" plans={saved.people.filter(({ skip }) => skip !== null)} line={({ skip }) => skip} />
              </>
            ) : (
              <AnswerNote answer={saved} />
            )}
            <DialogFooter>
              <Button type="button" autoFocus onClick={() => { setOpen(false); setLooked(null); setSaved(null); onDone(); }}>Close</Button>
            </DialogFooter>
          </div>
        ) : looked ? (
          <div className="grid gap-4">
            <p role="status" className="text-sm font-medium">{looked.people.length === 0 ? "Nothing changed yet." : changes.length === 0 ? "Nobody here would change." : `${people(changes.length)} would change: ${name}.`}</p>
            {!looked.ok && <AnswerNote answer={looked} />}
            <Names label="Changes" plans={changes} line={({ now }) => now && `Now: ${now}`} />
            <Names label="Stays as it is" plans={stays} line={({ skip }) => skip} />
            {looked.ok && <AnswerNote answer={looked} />}
            {looked.ok && changes.length > 0 && !NO_NOTE.includes(what) && <WhyBox value={note} onChange={setNote} disabled={busy} />}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setLooked(null)} disabled={busy}>Back</Button>
              {/* Focus was on the button that's gone now. */}
              {looked.ok && changes.length > 0 && <Button type="button" autoFocus onClick={() => void save()} disabled={busy}>{busy ? "Saving..." : `Change ${people(changes.length)}`}</Button>}
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={(event) => void look(event)} className="grid gap-4">
            {what === "track" && (
              <div className="grid gap-2">
                <Label htmlFor={`${id}-term`}>Semester</Label>
                <select id={`${id}-term`} className={selectClass} value={term} onChange={(event) => setTerm(event.target.value as typeof term)} disabled={busy}>
                  {TERMS.map((each) => <option key={each} value={each}>{TERM_LABELS[each]}</option>)}
                </select>
              </div>
            )}
            {what === "teaching" && (
              <div className="grid gap-2">
                <Label htmlFor={`${id}-add`}>Do what</Label>
                <select id={`${id}-add`} className={selectClass} value={add ? "add" : "take"} onChange={(event) => setAdd(event.target.value === "add")} disabled={busy}>
                  <option value="add">Give it</option>
                  <option value="take">Take it away</option>
                </select>
              </div>
            )}
            {what === "models" ? <GiveModels models={MODELS} changes={models} onChange={setModels} disabled={busy} /> : <div className="grid gap-2">
              <Label htmlFor={`${id}-to`}>{button}</Label>
              <select id={`${id}-to`} className={selectClass} value={to} onChange={(event) => setTo(event.target.value)} disabled={busy}>
                <option value="">Pick one</option>
                {what === "backend" && backends.map((one) => <option key={one.id} value={one.id} disabled={one.why !== null}>{one.name}</option>)}
                {what === "backend" && <option value={USUAL}>The usual ones</option>}
                {what === "track" && batch.tracks.map((track) => <option key={track} value={track}>{TRACK_LABELS[track]}</option>)}
                {what === "teaching" && teaches.map((one) => <option key={one.id} value={one.id}>{one.label}</option>)}
                {what === "team" && batch.teams.map((team) => <option key={team.id} value={team.id}>{team.name} ({team.semester})</option>)}
              </select>
              {what === "backend" && backends.some(({ why }) => why) && (
                <ul className="grid gap-1 text-sm text-muted-foreground">
                  {backends.flatMap((one) => (one.why ? [<li key={one.id}>{one.name} can&apos;t be picked. {one.why}</li>] : []))}
                </ul>
              )}
            </div>}
            <DialogFooter>
              <Button type="submit" disabled={busy || !name}>{busy ? "Checking..." : `Look at ${people(count)}`}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
