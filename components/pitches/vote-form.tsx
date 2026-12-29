"use client";

import { useId, useState, type FormEvent } from "react";

import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CREDIT, CREDITS, MAX, voteProblem, WORK, WORKS, type Credit, type Picked, type PitchPage, type VoteInput, type Work } from "@/lib/pitches/rules";

import { Field, FieldError, focusOn } from "./field";
import { UNSAVED } from "./pitch-form";

export type Option = { key: Picked; name: string };
type Draft = { first: Picked | null; second: Picked | null; reason: string; teammates: string; work: Work[]; credit: Credit | null };
export type VoteRefused = { message: string; field?: string };

const EMPTY: Draft = { first: null, second: null, reason: "", teammates: "", work: [], credit: null };

export function VoteForm({ vote, options, hasPitch, closed, onSave }: { vote: PitchPage["vote"]; options: Option[]; hasPitch: boolean; closed: boolean; onSave: (vote: VoteInput) => Promise<VoteRefused | null> }) {
  const id = useId();
  const [saved, setSaved] = useState<Draft>(() => (vote ? { first: vote.first, second: vote.second, reason: vote.reason, teammates: vote.teammates, work: vote.work, credit: vote.credit } : EMPTY));
  const [draft, setDraft] = useState(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const change = (some: Partial<Draft>) => setDraft((before) => ({ ...before, ...some }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useAskBeforeLeaving(() => dirty, UNSAVED);

  const onTheList = (key: Picked | null) => (options.some((option) => option.key === key) ? key : null);
  const [first, second] = [onTheList(draft.first), hasPitch ? null : onTheList(draft.second)];
  const needsSecond = !hasPitch && options.length > 1;
  // From a vote they saved, and not from a pick they just made.
  const gone = vote !== null && (onTheList(vote.first) === null || (needsSecond && vote.second !== null && onTheList(vote.second) === null));

  function refuse(found: Record<string, string>) {
    setErrors(found);
    const field = ["first", "second", "reason", "work", "credit"].find((name) => name in found);
    if (field) focusOn(`${id}-${field}`);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    const { reason, teammates, work, credit } = draft;
    const picked = first ? voteProblem({ first, second, reason: reason.trim() }, options.map(({ key }) => key), hasPitch) : { field: "first", message: "Pick one." };
    const found = { ...(picked && { [picked.field]: picked.message }), ...(work.length === 0 && { work: "Pick at least one." }), ...(credit === null && { credit: "Pick one." }) };
    if (!first || credit === null || Object.keys(found).length > 0) return refuse(found);
    setErrors({});
    setBusy(true);
    const sent = { first, second, reason: reason.trim(), teammates: teammates.trim(), work, credit };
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
    <Field id={`${id}-${name}`} label={label} error={errors[name]}>
      {(wiring) => (
        <Select value={value ?? ""} onValueChange={(next) => change({ [name]: next as Picked })} disabled={off}>
          <SelectTrigger {...wiring} className="w-full">
            <SelectValue placeholder="Pick one" />
          </SelectTrigger>
          <SelectContent>
            {others.map(({ key, name: words }) => (
              <SelectItem key={key} value={key}>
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
      {gone && !closed && <p className="rounded-lg border border-border bg-muted px-4 py-3 text-sm">Something you picked isn&apos;t on the list anymore. Pick another one and save. Your homework still counts as turned in.</p>}
      {picker("first", hasPitch ? "Your backup, in case your pitch isn't picked" : "Your first choice", first, options)}
      {needsSecond && picker("second", "Your second choice", second, options.filter(({ key }) => key !== first))}
      <Field id={`${id}-reason`} label={hasPitch ? "Why this one? (optional)" : "Why your first choice?"} hint="One sentence is enough." error={errors.reason}>
        {(wiring) => <Textarea {...wiring} rows={2} readOnly={off} maxLength={MAX.reason} value={draft.reason} onChange={({ target }) => change({ reason: target.value })} />}
      </Field>
      <Field id={`${id}-teammates`} label="Who you'd like on your team (optional)">
        {(wiring) => <Input {...wiring} readOnly={off} maxLength={MAX.teammates} value={draft.teammates} onChange={({ target }) => change({ teammates: target.value })} />}
      </Field>
      <fieldset className="grid gap-2" aria-describedby={errors.work && `${id}-work-error`}>
        <legend className="mb-1 text-sm font-medium">What you want to work on</legend>
        {WORKS.map((work, index) => (
          <div key={work} className="flex items-center gap-2">
            <Checkbox id={index === 0 ? `${id}-work` : `${id}-${work}`} disabled={off} checked={draft.work.includes(work)} onCheckedChange={(on) => change({ work: WORKS.filter((one) => (one === work ? on === true : draft.work.includes(one))) })} />
            <Label htmlFor={index === 0 ? `${id}-work` : `${id}-${work}`}>{WORK[work]}</Label>
          </div>
        ))}
        <FieldError id={`${id}-work`} error={errors.work} />
      </fieldset>
      <fieldset className="grid gap-2" aria-describedby={errors.credit && `${id}-credit-error`}>
        <legend className="mb-1 text-sm font-medium">Do you need this project for class credit?</legend>
        {CREDITS.map((credit, index) => (
          <label key={credit} className="flex w-fit items-center gap-2 text-sm font-medium">
            <input type="radio" id={index === 0 ? `${id}-credit` : undefined} name={`${id}-credit`} className="size-4 shrink-0 accent-primary" disabled={off} checked={draft.credit === credit} onChange={() => change({ credit })} />
            {CREDIT[credit]}
          </label>
        ))}
        <FieldError id={`${id}-credit`} error={errors.credit} />
      </fieldset>
      <div className="grid gap-2">
        {!closed && (
          <Button type="submit" className="w-fit" disabled={busy || (vote !== null && !dirty && !gone)}>
            {busy ? "Saving…" : vote ? "Save my changes" : "Turn in my vote"}
          </Button>
        )}
        {vote && dirty && !closed && <p className="text-sm text-muted-foreground">Your changes aren&apos;t saved yet.</p>}
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
      </div>
    </form>
  );
}
