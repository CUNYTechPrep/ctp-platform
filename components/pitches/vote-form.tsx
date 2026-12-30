"use client";

import { useId, useState, type FormEvent } from "react";

import { HelpIcon } from "@/components/ctp/help-icon";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { voteBoxes } from "@/lib/pitches/kept-form";
import { asksForProject, CREDIT, creditNeedsProject, CREDITS, MAX, pickIsGone, PREP, voteProblem, WORK, WORKS, type Credit, type Picked, type PitchPage, type VoteInput, type Work } from "@/lib/pitches/rules";

import { Field, FieldError, focusOn, NotSaved } from "./field";
import { UNSAVED } from "./pitch-form";
import { useKeptForm } from "./use-kept-form";

export type Option = { key: Picked; name: string };
type Draft = { first: Picked | null; second: Picked | null; reason: string; teammates: string; work: Work[]; credit: Credit | null };
export type VoteRefused = { message: string; field?: string };

const EMPTY: Draft = { first: null, second: null, reason: "", teammates: "", work: [], credit: null };

export function VoteForm({ keptAs, keptUntil, vote, options, hasPitch, closed, onSave }: { /** Where this browser keeps what isn't saved. */ keptAs: string; /** When votes close. */ keptUntil: string | null; vote: PitchPage["vote"]; options: Option[]; hasPitch: boolean; closed: boolean; onSave: (vote: VoteInput) => Promise<VoteRefused | null> }) {
  const id = useId();
  const [saved, setSaved] = useState<Draft>(() => (vote ? { first: vote.first, second: vote.second, reason: vote.reason, teammates: vote.teammates, work: vote.work, credit: vote.credit } : EMPTY));
  const [draft, setDraft] = useState(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** What picking a first choice did to the second one. */
  const [moved, setMoved] = useState<string | null>(null);
  /** What was wrong with an answer isn't true anymore once they change it. */
  function change(some: Partial<Draft>) {
    setDraft((before) => ({ ...before, ...some }));
    setErrors((before) => Object.fromEntries(Object.entries(before).filter(([name]) => !(name in some))));
    setProblem(null);
  }
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useAskBeforeLeaving(() => dirty, UNSAVED);
  const kept = useKeptForm<Draft>({ name: keptAs, until: keptUntil, schema: voteBoxes, saved, now: draft, from: vote?.updatedAt ?? null, use: setDraft });
  const button = vote ? "Save my changes" : "Turn in my vote";

  const onTheList = (key: Picked | null) => (options.some((option) => option.key === key) ? key : null);
  const [first, second] = [onTheList(draft.first), hasPitch ? null : onTheList(draft.second)];
  function choose(name: "first" | "second", next: Picked) {
    const swaps = name === "first" && next === second;
    setMoved(!swaps ? null : first ? "Your two choices switched places." : "That was your second choice, so pick another second one.");
    change(swaps ? { first: next, second: first } : { [name]: next });
  }
  /** Without a first choice they're asked already, so the page doesn't grow under them. */
  const asks = asksForProject(first, hasPitch);
  const needsSecond = !hasPitch && options.length > 1;
  // From a vote they saved, and not from a pick they just made.
  const gone = vote !== null && pickIsGone(vote, options.map(({ key }) => key), hasPitch);
  // They withdrew their pitch and their backup moved up, or there was only one choice when they voted.
  const movedUp = vote !== null && !gone && needsSecond && vote.second === null;

  // They pitched after they voted for interview prep, so nobody asked them yet.
  const unasked = vote !== null && asksForProject(vote.first, hasPitch) && vote.work.length === 0;

  function refuse(found: Record<string, string>) {
    setErrors(found);
    const field = ["first", "second", "reason", "work", "credit"].find((name) => name in found);
    if (field) focusOn(`${id}-${field}`);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setMoved(null);
    const { reason, teammates, work, credit } = draft;
    const picked = first ? voteProblem({ first, second, reason: reason.trim(), work }, options.map(({ key }) => key), hasPitch) : { field: "first", message: "Pick one." };
    const found = { ...(picked && { [picked.field]: picked.message }), ...(asks && work.length === 0 && { work: "Pick at least one." }), ...(credit === null && { credit: "Pick one." }) };
    if (!first || credit === null || Object.keys(found).length > 0) return refuse(found);
    setErrors({});
    setBusy(true);
    const sent = { first, second, reason: reason.trim(), teammates: asks ? teammates.trim() : "", work: asks ? work : [], credit };
    const wrong = await onSave(sent);
    setBusy(false);
    if (wrong?.field) return refuse({ [wrong.field]: wrong.message });
    setProblem(wrong?.message ?? null);
    if (wrong) return;
    setSaved(sent);
    setDraft(sent);
  }
  const off = busy || closed;
  const picker = (name: "first" | "second", label: string, value: Picked | null, others: Option[]) => (
    <Field id={`${id}-${name}`} label={label} required error={errors[name]}>
      {(wiring) => (
        <Select value={value ?? ""} onValueChange={(next) => choose(name, next as Picked)} disabled={off}>
          <SelectTrigger {...wiring} className="h-auto min-h-9 gap-2 whitespace-normal text-left wrap-anywhere [&>span]:line-clamp-none [&>svg]:shrink-0">
            <SelectValue placeholder="Pick one" />
          </SelectTrigger>
          {/* As wide as its box, so a long title wraps and the list stays on a phone's screen. */}
          <SelectContent className="max-w-(--radix-select-trigger-width)">
            {others.map(({ key, name: words }) => (
              <SelectItem key={key} value={key} className="wrap-anywhere">
                {words}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );

  return (
    <form noValidate onSubmit={submit} className="grid gap-5" aria-label="Your vote">
      {!closed && kept}
      {movedUp && !closed && <p className="rounded-lg border border-border bg-muted px-4 py-3 text-sm">Your vote needs a second choice now. Pick one{vote.reason === "" && ", say why,"} and save.</p>}
      {gone && !closed && <p className="rounded-lg border border-border bg-muted px-4 py-3 text-sm">Something you picked isn&apos;t on the list anymore. Pick another one and save. Your homework still counts as turned in.</p>}
      {unasked && !closed && <p className="rounded-lg border border-border bg-muted px-4 py-3 text-sm">You have a pitch now, so say what you want to work on too.</p>}
      {picker("first", hasPitch ? "Your backup, in case your pitch isn't picked" : "Your first choice", first, options)}
      {needsSecond && picker("second", "Your second choice", second, options.filter(({ key }) => key !== first))}
      {needsSecond && (
        <p role="status" className={moved ? "text-sm" : "sr-only"}>
          {moved}
        </p>
      )}
      <Field id={`${id}-reason`} label={hasPitch ? "Why this one? (optional)" : "Why your first choice?"} hint="One sentence is enough." required={!hasPitch} error={errors.reason}>
        {(wiring) => <Textarea {...wiring} rows={2} readOnly={off} maxLength={MAX.reason} value={draft.reason} onChange={({ target }) => change({ reason: target.value })} />}
      </Field>
      {asks && (
        <>
          <Field id={`${id}-teammates`} label="Who you'd like on your team (optional)">
            {(wiring) => <Input {...wiring} readOnly={off} maxLength={MAX.teammates} value={draft.teammates} onChange={({ target }) => change({ teammates: target.value })} />}
          </Field>
          <fieldset className="grid gap-2" aria-describedby={errors.work && `${id}-work-error`}>
            <legend className="mb-1 text-sm font-medium">What you want to work on</legend>
            {WORKS.map((work, index) => (
              <div key={work} className="flex items-center gap-2">
                <Checkbox id={index === 0 ? `${id}-work` : `${id}-${work}`} aria-invalid={errors.work ? true : undefined} aria-describedby={errors.work && `${id}-work-error`} disabled={off} checked={draft.work.includes(work)} onCheckedChange={(on) => change({ work: WORKS.filter((one) => (one === work ? on === true : draft.work.includes(one))) })} />
                <Label htmlFor={index === 0 ? `${id}-work` : `${id}-${work}`}>{WORK[work]}</Label>
              </div>
            ))}
            <FieldError id={`${id}-work`} error={errors.work} />
          </fieldset>
        </>
      )}
      <fieldset role="radiogroup" aria-required className="grid gap-2" aria-invalid={errors.credit ? true : undefined} aria-describedby={errors.credit && `${id}-credit-error`}>
        <legend className="mb-1 text-sm font-medium">Do you need this project for class credit?</legend>
        {CREDITS.map((credit, index) => (
          <label key={credit} className="flex w-fit items-center gap-2 text-sm font-medium">
            <input type="radio" id={index === 0 ? `${id}-credit` : undefined} name={`${id}-credit`} className="size-4 shrink-0 accent-primary" disabled={off} checked={draft.credit === credit} onChange={() => change({ credit })} />
            {CREDIT[credit]}
          </label>
        ))}
        {creditNeedsProject([first, second], draft.credit) && <p className="text-sm">Class credit needs a project, and you picked {PREP.title.toLowerCase()}. Ask your instructor about it.</p>}
        <FieldError id={`${id}-credit`} error={errors.credit} />
      </fieldset>
      <div className="grid gap-2">
        {!closed && (
          <div className="flex flex-wrap items-center gap-1">
            <Button type="submit" className="w-fit" disabled={busy || (vote !== null && !dirty && !gone && !unasked && !movedUp)}>
              {busy ? "Saving…" : button}
            </Button>
            <HelpIcon about="voting for a project" />
          </div>
        )}
        {/* After a try that went wrong, what's below says how it stands. */}
        {dirty && !closed && !busy && !problem && <NotSaved button={button} />}
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
      </div>
    </form>
  );
}
