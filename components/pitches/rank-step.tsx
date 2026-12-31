"use client";

import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { HelpIcon } from "@/components/ctp/help-icon";
import { PageCard } from "@/components/ctp/page-card";
import { Button } from "@/components/ui/button";
import { picksProblem, type Picked } from "@/lib/pitches/rules";
import { howManyToRank, rankAgain, stepHref, type Flow, type Option } from "@/lib/pitches/steps";

import { focusOn, Note } from "./field";
import { RankList } from "./rank-list";
import { NextOnPhone, ONLY_WIDE, StepBar } from "./step-bar";
import { useRanking, type StepProps } from "./use-ranking";

const LINK = "font-medium text-link underline underline-offset-4";

/** What they ranked, to look at. */
export const Ranked = ({ picks, options }: { picks: readonly (Picked | null)[]; options: readonly Option[] }) => (
  <ol className="divide-y divide-border">
    {picks.map((key, place) => (
      <li key={key ?? place} className="flex items-center gap-3 py-2.5">
        <span aria-hidden="true" className="w-6 shrink-0 font-heading text-xl font-semibold tabular-nums">
          {place + 1}
        </span>
        <span className="min-w-0 wrap-anywhere">{options.find((option) => option.key === key)?.name ?? "Something that isn't on the list anymore"}</span>
      </li>
    ))}
  </ol>
);

/** For whoever has nothing to rank: they pitched for class credit, or rankings closed before they did. The bar says which. */
export const NothingToRank = ({ flow }: { flow: Flow }) => (
  <p className="flex flex-wrap gap-x-6 gap-y-2">
    <AppLink href={stepHref(flow, "pitch")} className={LINK}>
      Go to the first step
    </AppLink>
    <AppLink href={stepHref(flow, "read")} className={LINK}>
      Read the pitches
    </AppLink>
  </p>
);

/** The third step: putting them in order. Nothing goes to the platform from here, because a ranking is saved together with the questions of the next step. */
export function RankStep(props: StepProps) {
  const { flow, title, dates, weekHref } = props;
  const router = useRouter();
  const id = useId();
  const { page, options, list, draft, change, dirty, kept, open, along, stands } = useRanking(props);
  const [error, setError] = useState<string | null>(null);
  const { vote } = page;
  const again = rankAgain(vote?.picks ?? null, list);

  function goOn() {
    const wrong = picksProblem(draft.picks, list);
    setError(wrong);
    if (wrong) focusOn(id);
    else router.push(stepHref(flow, "about-you"));
  }
  const next = (className?: string) => (
    <Button size="lg" className={className} onClick={goOn}>
      Next: about you <ArrowRight aria-hidden="true" />
    </Button>
  );
  const bar = { flow, title, weekHref, here: "rank" as const, along, due: dates.votes };

  if (!open)
    return (
      <>
        <StepBar {...bar} says={along.ranks ? "Rankings are closed." : "There's nothing to rank."} note={stands} />
        <div className="max-w-3xl">
          {along.ranks && vote ? (
            <PageCard id="your-ranking" title="Your ranking" who="Only you, your instructors and your track's staff see your ranking. Other fellows and your TA don't.">
              <Ranked picks={vote.picks} options={options} />
              <AppLink href={stepHref(flow, "about-you")} className={`w-fit ${LINK}`}>
                What you said about yourself
              </AppLink>
            </PageCard>
          ) : (
            <NothingToRank flow={flow} />
          )}
        </div>
      </>
    );
  return (
    <>
      <StepBar
        {...bar}
        says={howManyToRank(list)}
        lead={{ word: "Why", text: "Your instructor puts the teams together from everyone's ranking. A first choice isn't promised." }}
        note={stands}
        next={next(ONLY_WIDE)}
      />
      <div className="grid gap-6">
        {kept}
        {again && <Note>{again}</Note>}
        <RankList
          id={id}
          picks={draft.picks}
          options={options}
          error={error}
          readHref={(key) => stepHref(flow, "read", key)}
          onChange={(picks) => {
            change({ picks });
            setError(null);
          }}
        />
        <div className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          <p>{dirty ? `This isn't ${vote ? "saved" : "turned in"} yet. You do that on the next step.` : vote ? "This is the ranking you turned in." : "You turn it in on the next step."}</p>
          <HelpIcon about="ranking projects" />
        </div>
        <NextOnPhone>{next()}</NextOnPhone>
      </div>
    </>
  );
}
