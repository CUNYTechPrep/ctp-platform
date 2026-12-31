"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { ChoiceCards } from "@/components/ctp/choice-cards";
import { HelpIcon } from "@/components/ctp/help-icon";
import { PageCard } from "@/components/ctp/page-card";
import { QuietBox } from "@/components/ctp/quiet-box";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { asksForProject, CREDIT, CREDITS, creditNeedsProject, MAX, picksProblem, PREP, WORK, WORKS, type Credit, type PitchPage, type VoteInput, type Work } from "@/lib/pitches/rules";
import { stepHref } from "@/lib/pitches/steps";

import { Field, focusOn, Note, NotSaved } from "./field";
import { NothingToRank, Ranked } from "./rank-step";
import { NO_ANSWER, post, TRY_AGAIN } from "./send";
import { NextOnPhone, ONLY_WIDE, StepBar } from "./step-bar";
import { hasOf, useRanking, type StepProps } from "./use-ranking";

const WHO = "Only you, your instructors and your track's staff see your ranking and these answers. Other fellows and your TA don't.";
type Wrong = { reason?: string; work?: string; credit?: string };

/** Someone who ranked before we stopped asking still has their answer. */
const FromBefore = ({ vote }: { vote: PitchPage["vote"] }) =>
  vote?.teammates ? (
    <QuietBox label="Who you'd like on your team">
      <p>{vote.teammates}</p>
      <p className="text-sm text-muted-foreground">We don&apos;t ask this anymore. Your instructors and your track&apos;s staff can still read what you wrote.</p>
    </QuietBox>
  ) : null;

/** Their answers, once nothing can change anymore. */
const Answers = ({ vote }: { vote: NonNullable<PitchPage["vote"]> }) => (
  <dl className="grid gap-4 [&_dd]:max-w-prose [&_dd]:wrap-anywhere [&_dt]:font-heading [&_dt]:text-lg [&_dt]:font-semibold">
    {vote.reason && (
      <div>
        <dt>Why your first choice</dt>
        <dd>{vote.reason}</dd>
      </div>
    )}
    {vote.work.length > 0 && (
      <div>
        <dt>What you want to work on</dt>
        <dd>{vote.work.map((work) => WORK[work]).join(", ")}</dd>
      </div>
    )}
    <div>
      <dt>Class credit</dt>
      <dd>{CREDIT[vote.credit]}</dd>
    </div>
  </dl>
);

/** The fourth step: the questions that go with a ranking. Its button is the only one that sends the ranking to the platform. */
export function AboutStep(props: StepProps) {
  const { flow, title, itemId, userId, dates, weekHref } = props;
  const router = useRouter();
  const id = useId();
  const { page, setPage, options, list, draft, change, isSaved, dirty, kept, looked, open, along, stands } = useRanking(props);
  const [errors, setErrors] = useState<Wrong>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const words = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLHeadingElement>(null);
  // On a phone the button is at the end of the page, and what it did is said at the top.
  useEffect(() => {
    if (problem || said) words.current?.scrollIntoView({ block: "nearest" });
  }, [problem, said]);

  const { vote, votes, own } = page;
  /** It closed while they were writing. What they wrote can still be copied. */
  const closed = !votes.open;
  const off = busy || closed;
  const asks = asksForProject(draft.picks[0]);
  /** Until they answer it here, it's what they said on their pitch. That isn't something they filled in, so it doesn't count as a change. */
  const credit = draft.credit ?? own?.credit ?? null;
  const first = picksProblem(draft.picks, list);
  const unasked = vote !== null && asksForProject(vote.picks[0]) && vote.work.length === 0;
  const button = vote ? "Save my changes" : "Turn in my ranking";

  /** What was wrong with an answer isn't true anymore once they change it. */
  function answer(some: Partial<{ reason: string; work: Work[]; credit: Credit }>) {
    change(some);
    setErrors((before) => Object.fromEntries(Object.entries(before).filter(([name]) => !(name in some))));
    setProblem(null);
    setSaid(null);
  }
  function refuse(found: Wrong) {
    setErrors(found);
    if (found.reason) return focusOn(`${id}-reason`);
    const question = found.work ? "work" : "credit";
    window.setTimeout(() => document.getElementById(`${id}-${question}`)?.querySelector("input")?.focus());
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setSaid(null);
    const reason = draft.reason.trim();
    // All of them at once, so they don't come back for one after the other.
    const found: Wrong = { ...(reason === "" && { reason: "Say why, in a sentence." }), ...(asks && draft.work.length === 0 && { work: "Pick at least one." }), ...(credit === null && { credit: "Pick one." }) };
    if (credit === null || Object.keys(found).length > 0) return refuse(found);
    setErrors({});
    setBusy(true);
    const sent: VoteInput = { picks: draft.picks.filter((key) => key !== null), reason, work: asks ? draft.work : [], credit };
    const back = await post(itemId, "vote", { openedBy: userId, expected: vote?.updatedAt ?? null, vote: sent });
    setBusy(false);
    if (back?.ok && back.page) {
      setPage({ ...back.page, has: hasOf(back.page) });
      isSaved({ picks: sent.picks, reason, work: sent.work, credit });
      setSaid("Your ranking is saved.");
      router.refresh();
      return;
    }
    // Their ranking stays as this page knows it. Otherwise the next save would go over what another tab saved.
    if (back?.page) setPage({ ...back.page, vote, has: hasOf(back.page) });
    if (back?.field === "reason" || back?.field === "work") return refuse({ [back.field]: back.message });
    setProblem(back ? (back.message ?? TRY_AGAIN) : NO_ANSWER);
    // The button they pressed can be gone then, because there's nothing to send anymore.
    window.setTimeout(() => {
      if (document.activeElement === document.body) top.current?.focus();
    });
  }

  const bar = { flow, title, weekHref, here: "about-you" as const, along, due: dates.votes, titleRef: top };
  const rank = stepHref(flow, "rank");

  if (!open)
    return (
      <>
        <StepBar {...bar} says={along.ranks ? "Rankings are closed." : "There's nothing to rank."} note={stands} />
        <div className="grid max-w-3xl gap-6">
          {along.ranks && vote ? (
            <PageCard id="about-you" title="About you" who={WHO}>
              <Answers vote={vote} />
              <FromBefore vote={vote} />
              <AppLink href={rank} className="w-fit font-medium text-link underline underline-offset-4">
                Your ranking
              </AppLink>
            </PageCard>
          ) : (
            <NothingToRank flow={flow} />
          )}
        </div>
      </>
    );
  // They came here first, or something they ranked is gone since. This browser can still have it, so ask it before saying so.
  if (looked && first && !closed)
    return (
      <>
        <StepBar
          {...bar}
          says="Rank your choices first."
          lead={{ word: "Why", text: "What we ask here goes with your ranking." }}
          note={stands}
          next={
            <Button asChild size="lg">
              <AppLink href={rank}>
                Rank <ArrowRight aria-hidden="true" />
              </AppLink>
            </Button>
          }
        />
        <div ref={words} className="grid max-w-3xl gap-4">
          {kept}
          <p role={problem ? "alert" : undefined} className="font-medium">
            {problem ?? first}
          </p>
          {draft.picks.length > 0 && <Ranked picks={draft.picks} options={options} />}
          {draft.reason.trim() !== "" && <p>What you wrote on this page is still here. You see it again once your ranking is long enough.</p>}
        </div>
      </>
    );
  const send = (className?: string) =>
    !closed && (
      <Button type="submit" form={`${id}-form`} size="lg" className={className} disabled={busy || (vote !== null && !dirty && !unasked)}>
        {busy ? "Saving…" : button}
      </Button>
    );
  return (
    <>
      <StepBar {...bar} says={asks ? "Three short questions about you." : "Two short questions about you."} lead={{ word: "Why", text: "They help your instructor put you on a team that fits." }} note={stands} next={send(ONLY_WIDE)} />
      <div className="grid gap-6">
        <div ref={words} className="grid scroll-mt-24 gap-3">
          {!closed && kept}
          {unasked && !closed && <Note>Say what you want to work on too.</Note>}
          {/* After a try that went wrong, what's below says how it stands. */}
          {dirty && !kept && !off && !problem && <NotSaved button={button} />}
          {problem && (
            <p role="alert" className="font-medium text-destructive">
              {problem}
            </p>
          )}
          {/* Always there, so a screen reader hears it change. */}
          <p role="status" className={said ? "font-medium" : "sr-only"}>
            {said}
          </p>
        </div>
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
          <PageCard id="about-you" title="About you" help={<HelpIcon about="ranking projects" />} main>
            <form id={`${id}-form`} noValidate onSubmit={submit} aria-label="About you" className="grid gap-7">
              <Field id={`${id}-reason`} label="Why your first choice?" hint="One sentence is enough." large required error={errors.reason}>
                {(wiring) => <Textarea {...wiring} rows={3} readOnly={off} maxLength={MAX.reason} value={draft.reason} onChange={({ target }) => answer({ reason: target.value })} />}
              </Field>
              {asks && (
                <div id={`${id}-work`}>
                  <ChoiceCards many legend="What you want to work on" about="Pick at least one." options={WORKS.map((work) => ({ value: work, label: WORK[work] }))} value={draft.work} disabled={off} problem={errors.work ?? null} onChange={(picked) => answer({ work: WORKS.filter((work) => picked.includes(work)) })} />
                </div>
              )}
              <div id={`${id}-credit`} className="grid gap-2">
                <ChoiceCards legend="Do you need a project for class credit?" options={CREDITS.map((one) => ({ value: one, label: CREDIT[one] }))} value={credit} disabled={off} problem={errors.credit ?? null} onChange={(picked) => answer({ credit: picked as Credit })} />
                {creditNeedsProject(draft.picks, credit) && <p className="text-sm">Class credit needs a project, so you won&apos;t be put on {PREP.title.toLowerCase()}.</p>}
              </div>
              <NextOnPhone>{send()}</NextOnPhone>
            </form>
          </PageCard>
          <div className="grid gap-4">
            <PageCard
              id="your-ranking"
              title="Your ranking"
              end={
                !closed && (
                  <AppLink href={rank} className="font-medium text-link underline underline-offset-4">
                    Change it
                  </AppLink>
                )
              }
              who={WHO}
            >
              <Ranked picks={draft.picks} options={options} />
            </PageCard>
            <FromBefore vote={vote} />
          </div>
        </div>
      </div>
    </>
  );
}
