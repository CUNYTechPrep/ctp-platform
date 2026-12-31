"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { AskFirst } from "@/components/ctp/ask-first";
import { More } from "@/components/ctp/more";
import { MovedParts } from "@/components/ctp/moved-parts";
import { PageCard } from "@/components/ctp/page-card";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { ExcuseBox } from "@/components/homework/excuse-box";
import { Button } from "@/components/ui/button";
import type { Excuse } from "@/lib/homework/excuse-state";
import { formKeeper, formKey, pitchBoxes, readForm } from "@/lib/pitches/kept-form";
import { CREDIT, isTheirProject, type PitchInput, type PitchPage } from "@/lib/pitches/rules";
import { pitchSaved, withdrawn } from "@/lib/pitches/standing";
import { stepHref } from "@/lib/pitches/steps";

import { PitchForm } from "./pitch-form";
import { PitchText } from "./pitch-text";
import { NO_ANSWER, post, TRY_AGAIN } from "./send";
import { StepBar } from "./step-bar";
import { hasOf, useRanking, type StepProps } from "./use-ranking";

const OwnPitch = ({ own }: { own: NonNullable<PitchPage["own"]> }) => (
  <div className="grid gap-3">
    <h3 className="wrap-anywhere font-medium">{own.title}</h3>
    <More text="Read your pitch">
      <div>
        <PitchText {...own} />
        <p className="mt-3 text-sm">
          <span className="font-medium">For class credit:</span> {own.credit ? CREDIT[own.credit] : "You didn't say"}
        </p>
      </div>
    </More>
  </div>
);

/** The first step, and the page of the homework itself: what's turned in, their own pitch, and asking to be excused. */
export function PitchStep({ excuse, facts, over, about, ...rest }: Omit<StepProps, "excused"> & {
  excuse: Excuse | null;
  /** In the bar, like that it's turned in. */
  facts?: ReactNode;
  /** Right under the bar, like whose section it is. */
  over?: ReactNode;
  /** What the homework says. */
  about?: ReactNode;
}) {
  const props: StepProps = { ...rest, excused: excuse !== null };
  const { flow, title, itemId, userId, first, dates, weekHref, looking = false } = props;
  const router = useRouter();
  const { page, setPage, along, stands } = useRanking(props);
  /** Whether they could still pitch when they opened it. A newer `first` doesn't take the form away, with what they typed. */
  const [opened] = useState(first.pitches.open);
  const [said, setSaid] = useState<string | null>(null);
  const [notWithdrawn, setNotWithdrawn] = useState<string | null>(null);
  /** The form is long, so it opens when they press for it. */
  const [writing, setWriting] = useState(false);
  const pitchPart = useRef<HTMLDivElement>(null);
  const pitchKey = formKey(userId, itemId, "pitch");
  useEffect(() => {
    // They typed something before that isn't saved, so it's not something to go looking for.
    if (first.pitches.open && !looking && readForm(formKeeper(pitchKey).read(), pitchBoxes, new Date())) setWriting(true);
  }, [first, looking, pitchKey]);
  function write() {
    setWriting(true);
    window.setTimeout(() => pitchPart.current?.querySelector("input")?.focus());
  }
  const { pitches, votes, own, vote, start, has } = page;
  const [read, rank] = [stepHref(flow, "read"), stepHref(flow, "rank")];
  const moved = useMemo(() => ({ list: read, vote: along.ranks ? rank : read }), [read, rank, along.ranks]);

  /** Null when it's saved. */
  async function send(body: object, done: string): Promise<string | null> {
    setSaid(null);
    const answer = await post(itemId, "pitch", { ...body, openedBy: userId });
    if (!answer) return NO_ANSWER;
    const { page: next } = answer;
    if (answer.ok && next) {
      setPage({ ...next, has: hasOf(next) });
      setSaid(done);
      router.refresh();
      return null;
    }
    // Their own pitch stays as this page knows it. Otherwise the next save would go over what another tab saved.
    if (next) setPage({ ...next, own, start, has: hasOf(next) });
    return answer.message ?? TRY_AGAIN;
  }
  const save = (pitch: PitchInput) => send({ expected: own?.updatedAt ?? null, pitch }, pitchSaved(isTheirProject(pitch), vote !== null));
  async function withdraw(): Promise<boolean> {
    const wrong = await send({ expected: own?.updatedAt, pitch: null }, withdrawn(vote !== null, vote !== null && own !== null && vote.picks.includes(`pitch:${own.id}`)));
    setNotWithdrawn(wrong);
    if (!wrong) {
      const keeper = formKeeper(pitchKey);
      keeper.read();
      keeper.drop();
      setWriting(false);
    }
    return true;
  }
  async function askExcuse(reason: string | null): Promise<string | null> {
    const answer = await post(itemId, "excuse", { openedBy: userId, reason });
    // With an answer to their request in the meantime, the page shows that. Any other time a new page would take away what they typed.
    if (answer?.ok || answer?.clash) router.refresh();
    return !answer ? "The platform can't be reached right now. Try again in a moment." : answer.ok ? null : (answer.message ?? TRY_AGAIN);
  }

  const toRank = along.ranks && (has.vote || !votes.open);
  return (
    <>
      <MovedParts parts={moved} />
      <StepBar
        flow={flow}
        title={title}
        weekHref={weekHref}
        here="pitch"
        along={along}
        facts={facts}
        says={title}
        lead={looking ? undefined : { word: "Now", text: stands }}
        note={`${dates.both}${has.theirs ? "" : " A first choice isn't promised. Your instructor puts the teams together."}`}
        next={
          <Button asChild size="lg">
            <Link href={toRank ? rank : read}>
              {toRank ? "Your ranking" : looking || has.theirs ? "What fellows can rank" : "Read the pitches"} <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        }
      />
      <div className="grid max-w-3xl gap-8">
        {over}
        {about}
        {!looking && (own || pitches.open || opened) && (
          <PageCard id="pitch" title="Your pitch" main>
            {pitches.open || opened ? (
              <>
                <p>Have an idea you want to build? Pitch it, and your section can rank it too. This part is up to you.</p>
                <WhoSeesIt open>The fellows in your section read your pitch with your name, and so do your TA, your instructors and your track&apos;s staff.</WhoSeesIt>
                {writing ? (
                  <div ref={pitchPart}>
                    <PitchForm keptAs={pitchKey} keptUntil={votes.until} own={own} start={start} closed={!pitches.open} onSave={save} />
                  </div>
                ) : (
                  <>
                    {own && <OwnPitch own={own} />}
                    {pitches.open && (
                      <Button variant="outline" className="w-fit" onClick={write}>
                        {own ? "Change my pitch" : "Write a pitch"}
                      </Button>
                    )}
                  </>
                )}
                {/* Always there, so a screen reader hears it change. */}
                <p role="status" className={said ? "font-medium" : "sr-only"}>
                  {said}
                </p>
                {own && pitches.open && (
                  <div className="grid justify-items-start gap-2">
                    <AskFirst
                      name="for this homework"
                      title="Withdraw your pitch?"
                      body={<p>We delete what you wrote, and it goes off your section&apos;s list. Whoever ranked it can pick something else.{has.theirs && !vote && " You have to rank your choices then, because this homework won't be turned in anymore."}</p>}
                      doIt="Withdraw my pitch"
                      doing="Withdrawing…"
                      keep="Keep my pitch"
                      trigger={<Button variant="outline" size="sm">Withdraw my pitch</Button>}
                      onYes={withdraw}
                    />
                    {notWithdrawn && (
                      <p role="alert" className="text-sm text-destructive">
                        {notWithdrawn}
                      </p>
                    )}
                  </div>
                )}
              </>
            ) : (
              own && <OwnPitch own={own} />
            )}
          </PageCard>
        )}
        {!looking && !has.theirs && !has.vote && <ExcuseBox excuse={excuse} closed={!votes.open} untilVotesClose onAsk={askExcuse} />}
      </div>
    </>
  );
}
