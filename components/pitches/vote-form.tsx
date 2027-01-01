"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";

import { HelpIcon } from "@/components/ctp/help-icon";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { voteBoxes } from "@/lib/pitches/kept-form";
import { asksForProject, creditNeedsProject, leastRanked, MAX, pickIsGone, PREP, voteProblem, WORK, WORKS, type Credit, type Picked, type PitchPage, type VoteInput, type Work } from "@/lib/pitches/rules";

import { CreditQuestion, Field, FieldError, focusOn, NotSaved } from "./field";
import { UNSAVED } from "./pitch-form";
import { RankList, type Option } from "./rank-list";
import { useKeptForm } from "./use-kept-form";

type Draft = { picks: (Picked | null)[]; reason: string; teammates: string; work: Work[]; credit: Credit | null };
export type VoteRefused = { message: string; field?: string };

const Note = ({ children }: { children: ReactNode }) => <p className="rounded-lg border border-border bg-muted px-4 py-3 text-sm">{children}</p>;

export function VoteForm({ keptAs, keptUntil, vote, options, pitchCredit, closed, onTeam = false, onSave }: { /** Where this browser keeps what isn't saved. */ keptAs: string; /** When rankings close. */ keptUntil: string | null; vote: PitchPage["vote"]; options: Option[]; /** What they said on their pitch, so a first ranking starts with it. */ pitchCredit: Credit | null; closed: boolean; /** They have a team already, so nothing asks them to rank again. They still can. */ onTeam?: boolean; onSave: (vote: VoteInput) => Promise<VoteRefused | null> }) {
  const id = useId();
  const [saved, setSaved] = useState<Draft>(() => (vote ? { picks: vote.picks, reason: vote.reason, teammates: vote.teammates, work: vote.work, credit: vote.credit } : { picks: [], reason: "", teammates: "", work: [], credit: null }));
  const [draft, setDraft] = useState(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** What was wrong with an answer isn't true anymore once they change it. */
  function change(some: Partial<Draft>) {
    setDraft((before) => ({ ...before, ...some }));
    setErrors((before) => Object.fromEntries(Object.entries(before).filter(([name]) => !(name in some))));
    setProblem(null);
  }
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useAskBeforeLeaving(() => dirty, UNSAVED);
  const kept = useKeptForm<Draft>({ name: keptAs, until: keptUntil, schema: voteBoxes, saved, now: draft, from: vote?.updatedAt ?? null, use: setDraft });
  const button = vote ? "Save my changes" : "Turn in my ranking";

  const list = options.map(({ key }) => key);
  const least = leastRanked(list);
  const { picks } = draft;
  /** Until they answer it here. It isn't something they typed, so it doesn't make the form unsaved. */
  const credit = draft.credit ?? pitchCredit;
  const asks = asksForProject(picks[0]);
  // From a ranking they saved, and not from what they do with it now.
  const gone = vote !== null && pickIsGone(vote.picks, list);
  const short = vote !== null && !gone && vote.picks.length < least;
  const unasked = vote !== null && asksForProject(vote.picks[0]) && vote.work.length === 0;

  function refuse(found: Record<string, string>) {
    setErrors(found);
    const field = ["picks", "reason", "work", "credit"].find((name) => name in found);
    if (field) focusOn(`${id}-${field}`);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    const reason = draft.reason.trim();
    const wrong = voteProblem({ picks, reason, work: draft.work }, list);
    // All of them at once, so they don't come back for one after the other.
    const found = { ...(wrong && { [wrong.field]: wrong.message }), ...(reason === "" && { reason: "Say why, in a sentence." }), ...(asks && draft.work.length === 0 && { work: "Pick at least one." }), ...(credit === null && { credit: "Pick one." }) };
    if (credit === null || Object.keys(found).length > 0) return refuse(found);
    setErrors({});
    setBusy(true);
    const sent = { picks: picks.filter((key) => key !== null), reason, teammates: asks ? draft.teammates.trim() : "", work: asks ? draft.work : [], credit };
    const refused = await onSave(sent);
    setBusy(false);
    if (refused?.field) return refuse({ [refused.field]: refused.message });
    setProblem(refused?.message ?? null);
    if (refused) return;
    setSaved(sent);
    setDraft(sent);
  }
  const off = busy || closed;

  return (
    <form noValidate onSubmit={submit} className="grid gap-6" aria-label="Your ranking">
      {!closed && kept}
      {gone && !closed && <Note>Something you ranked isn&apos;t on the list anymore. {onTeam ? "You're on a team already, so you don't have to change anything." : "Put another choice there and save. Your homework still counts as turned in."}</Note>}
      {short && !closed && !onTeam && <Note>The list is longer now. Rank at least {least} and save. Your homework still counts as turned in.</Note>}
      {unasked && !gone && !short && !closed && !onTeam && <Note>Say what you want to work on too.</Note>}
      <RankList id={`${id}-picks`} picks={picks} options={options} least={least} disabled={off} error={errors.picks} onChange={(next) => change({ picks: next })} />
      <Field id={`${id}-reason`} label="Why your first choice?" hint="One sentence is enough." required error={errors.reason}>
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
      <CreditQuestion id={`${id}-credit`} question="Do you need a project for class credit?" value={credit} disabled={off} error={errors.credit} onChange={(next) => change({ credit: next })}>
        {creditNeedsProject(picks, credit) && <p className="text-sm">Class credit needs a project, so you won&apos;t be put on {PREP.title.toLowerCase()}.</p>}
      </CreditQuestion>
      <div className="grid gap-2">
        {!closed && (
          <div className="flex flex-wrap items-center gap-1">
            <Button type="submit" className="w-fit" disabled={busy || (vote !== null && !dirty && !gone && !unasked && !short)}>
              {busy ? "Saving…" : button}
            </Button>
            <HelpIcon about="ranking projects" />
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
