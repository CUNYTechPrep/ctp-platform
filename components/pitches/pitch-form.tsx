"use client";

import { useId, useState, type FormEvent } from "react";

import { HelpIcon } from "@/components/ctp/help-icon";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { pitchBoxes } from "@/lib/pitches/kept-form";
import { MAX, pitchSchema, THINGS, type Credit, type PitchInput, type PitchPage, type PitchWords } from "@/lib/pitches/rules";

import { CreditQuestion, Field, focusOn, NotSaved } from "./field";
import { useKeptForm } from "./use-kept-form";

const ORDER = ["title", "problem", "audience", ...Array.from({ length: THINGS }, (_, index) => `canDo.${index}`), "lookingFor", "credit"];
type Draft = PitchWords & { credit: Credit | null };
export const UNSAVED = "What you changed here isn't saved. Leave anyway?";

/** Says what's wrong, or null when it's saved. */
export function PitchForm({ keptAs, keptUntil, own, start, closed, onSave }: { /** Where this browser keeps what isn't saved. */ keptAs: string; /** When rankings close. */ keptUntil: string | null; own: PitchPage["own"]; start: PitchPage["start"]; /** It closed while they were writing. */ closed: boolean; onSave: (pitch: PitchInput) => Promise<string | null> }) {
  const id = useId();
  const [saved, setSaved] = useState<Draft>(() => (own ? { title: own.title, problem: own.problem, audience: own.audience, canDo: own.canDo, solo: own.solo, lookingFor: own.lookingFor, credit: own.credit } : { title: "", problem: start?.body ?? "", audience: "", canDo: Array<string>(THINGS).fill(""), solo: false, lookingFor: "", credit: null }));
  const [pitch, setPitch] = useState(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** What was wrong with a box isn't true anymore once they change it. */
  function change(some: Partial<Draft>, field = Object.keys(some)[0]!) {
    setPitch((before) => ({ ...before, ...some }));
    setErrors((before) => Object.fromEntries(Object.entries(before).filter(([name]) => name !== field)));
    setProblem(null);
  }
  const dirty = JSON.stringify(pitch) !== JSON.stringify(saved);
  useAskBeforeLeaving(() => dirty, UNSAVED);
  const { box: kept } = useKeptForm({ name: keptAs, until: keptUntil, schema: pitchBoxes, saved, now: pitch, from: own?.updatedAt ?? null, use: setPitch });
  const button = own ? "Save my changes" : "Turn in my pitch";

  async function submit(event: FormEvent) {
    event.preventDefault();
    const checked = pitchSchema.safeParse(pitch);
    const found: Record<string, string> = {};
    for (const { path, message } of checked.error?.issues ?? []) found[path.join(".")] ??= message;
    setErrors(found);
    setProblem(null);
    if (!checked.success) {
      const first = ORDER.find((name) => name in found);
      if (first) focusOn(`${id}-${first}`);
      return;
    }
    setBusy(true);
    const wrong = await onSave(checked.data);
    setBusy(false);
    setProblem(wrong);
    if (wrong) return;
    setSaved(checked.data);
    setPitch(checked.data);
  }
  // What they wrote can still be copied while it's saved, and after it closed.
  const box = { readOnly: busy || closed };

  return (
    <form noValidate onSubmit={submit} className="grid gap-5" aria-label="Your pitch">
      {!closed && kept}
      {!own && start && <p className="text-sm">The box for the problem starts with what you wrote for {start.title}. Change it as much as you like.</p>}
      <Field id={`${id}-title`} label="Title" required error={errors.title}>
        {(wiring) => <Input {...wiring} {...box} maxLength={MAX.title} value={pitch.title} onChange={({ target }) => change({ title: target.value })} />}
      </Field>
      <Field id={`${id}-problem`} label="The problem" required error={errors.problem}>
        {(wiring) => <Textarea {...wiring} {...box} rows={5} maxLength={MAX.problem} value={pitch.problem} onChange={({ target }) => change({ problem: target.value })} />}
      </Field>
      <Field id={`${id}-audience`} label="Who it's for" required error={errors.audience}>
        {(wiring) => <Input {...wiring} {...box} maxLength={MAX.audience} value={pitch.audience} onChange={({ target }) => change({ audience: target.value })} />}
      </Field>
      <fieldset className="grid gap-3">
        <legend className="mb-1 text-sm font-medium">Three things they can do with it</legend>
        {pitch.canDo.map((thing, index) => (
          <Field key={index} id={`${id}-canDo.${index}`} label={`Thing ${index + 1}`} required error={errors[`canDo.${index}`]}>
            {(wiring) => <Input {...wiring} {...box} maxLength={MAX.canDo} value={thing} onChange={({ target }) => change({ canDo: pitch.canDo.map((other, at) => (at === index ? target.value : other)) }, `canDo.${index}`)} />}
          </Field>
        ))}
      </fieldset>
      <div className="flex items-center gap-3">
        <Switch id={`${id}-solo`} checked={pitch.solo} disabled={busy || closed} onCheckedChange={(solo) => change({ solo })} />
        <Label htmlFor={`${id}-solo`}>I want to build this alone</Label>
      </div>
      {!pitch.solo && (
        <Field id={`${id}-lookingFor`} label="Who you're looking for" hint="Like someone who enjoys design, or two people for the back end." required error={errors.lookingFor}>
          {(wiring) => <Input {...wiring} {...box} maxLength={MAX.lookingFor} value={pitch.lookingFor} onChange={({ target }) => change({ lookingFor: target.value })} />}
        </Field>
      )}
      <CreditQuestion id={`${id}-credit`} question="Would you use this project for class credit?" value={pitch.credit} disabled={busy || closed} error={errors.credit} onChange={(credit) => change({ credit })}>
        <p className="text-sm text-muted-foreground">Only you, your instructors and your track&apos;s staff see your answer. Your section and your TA don&apos;t.</p>
        <p role="status" className="text-sm empty:sr-only">
          {pitch.credit === "YES" && "Then this is your project, alone or with a team, and you don't rank anything."}
          {(pitch.credit === "NO" || pitch.credit === "NOT_SURE") && "Then rank your choices too. Your own pitch can be one of them."}
        </p>
      </CreditQuestion>
      <div className="grid gap-2">
        {!closed && (
          <div className="flex flex-wrap items-center gap-1">
            <Button type="submit" className="w-fit" disabled={busy || (own !== null && !dirty)}>
              {busy ? "Saving…" : button}
            </Button>
            <HelpIcon about="writing a pitch" />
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
