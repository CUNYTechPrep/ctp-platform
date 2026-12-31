"use client";

import { ArrowRight, Check, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { LinkRow, LinkRows } from "@/components/ctp/link-rows";
import { PageCard } from "@/components/ctp/page-card";
import { PreviousNext } from "@/components/ctp/previous-next";
import { Button } from "@/components/ui/button";
import { MOST_RANKED, pickIsGone, placeInWords } from "@/lib/pitches/rules";
import { addPick, isNow, stepHref, type Option } from "@/lib/pitches/steps";

import { PitchText } from "./pitch-text";
import { StepBar } from "./step-bar";
import { useRanking, type StepProps } from "./use-ranking";

const LINK = "font-medium text-link underline underline-offset-4";
const CHANGED = "Changed since you ranked it";
/** The heading of the one they read. */
const READING = "reading";

/** The second step: everything on their list, one at a time. Staff read the same. */
export function ReadStep({ show, over, ...props }: StepProps & { /** What to read, as it is in the address. Without one that's there, it's the first. */ show?: string; /** Right under the bar, like whose section it is. */ over?: ReactNode }) {
  const { flow, title, dates, weekHref, looking = false } = props;
  const { page, options, list, draft, change, kept, open, along } = useRanking(props);
  const [said, setSaid] = useState<string | null>(null);
  const missing = show !== undefined && !options.some(({ key }) => key === show);
  const at = Math.max(0, options.findIndex(({ key }) => key === show));
  const now = options[at]!;
  const order = useRef<HTMLParagraphElement>(null);
  const read = useRef(now.key);
  useEffect(() => {
    if (read.current === now.key) return;
    read.current = now.key;
    setSaid(null);
    // They picked another one, so that's where they go on, also when the list is under it.
    const heading = document.getElementById(READING);
    if (heading) heading.tabIndex = -1;
    heading?.focus();
  }, [now.key]);

  const placeOf = ({ key }: Option) => draft.picks.indexOf(key) + 1;
  const place = placeOf(now);
  const full = draft.picks.length >= MOST_RANKED && !pickIsGone(draft.picks, list);
  function add() {
    const next = addPick(draft.picks, now.key, list);
    change({ picks: next.picks });
    setSaid(isNow(now.name, next.place));
    window.setTimeout(() => order.current?.querySelector("a")?.focus());
  }
  const rowOf = (option: Option) => (
    <LinkRow
      key={option.key}
      href={stepHref(flow, "read", option.key)}
      title={option.title}
      detail={(option.by || option.changed) && [option.by, option.alone && "They want to build it alone", option.changed && CHANGED].filter(Boolean).join(". ")}
      end={placeOf(option) > 0 && `Your ${placeInWords(placeOf(option))} choice`}
      current={option === now}
    />
  );
  const pitches = options.filter(({ pitch }) => pitch);
  const neighbor = (option: Option | undefined) => (option ? { href: stepHref(flow, "read", option.key), name: option.title } : null);

  return (
    <>
      <StepBar
        flow={flow}
        title={title}
        weekHref={weekHref}
        here="read"
        along={along}
        due={dates.votes}
        says={looking || page.has.theirs ? "What fellows can rank." : "Read what you can rank."}
        lead={{ word: "Why", text: "A title says little about what you'd build." }}
        note={`Everyone in your section can read every pitch, with who wrote it.${page.pitches.open ? " More pitches can come in until pitches close." : ""}`}
        next={
          along.ranks && (
            <Button asChild size="lg">
              <Link href={stepHref(flow, "rank")}>
                {open ? "Rank" : "Your ranking"} <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          )
        }
      />
      <div className="grid gap-6">
        {over}
        {kept}
        {missing && <p className="font-medium">That one isn&apos;t on the list anymore. Here&apos;s the first one that is.</p>}
        {/* The one they read is first, so on a phone they don't have to go past the list to get to it. */}
        <div className="grid items-start gap-8 lg:grid-cols-[22rem_minmax(0,1fr)]">
          <PageCard id={READING} title={now.title} main>
            {now.by && <p className="-mt-3 text-muted-foreground">{now.by}</p>}
            {now.changed && <p className="font-medium">{CHANGED}</p>}
            {now.pitch ? <PitchText {...now.pitch} large /> : now.about ? <p className="max-w-prose whitespace-pre-line wrap-anywhere">{now.about}</p> : <p className="text-muted-foreground">There&apos;s no description of this one.</p>}
            {open && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {place > 0 ? (
                  <p ref={order} className="flex flex-wrap items-center gap-x-2">
                    <Check className="size-4 shrink-0 text-success" aria-hidden="true" />
                    It&apos;s your {placeInWords(place)} choice.
                    <AppLink href={stepHref(flow, "rank")} className={LINK}>
                      Change the order
                    </AppLink>
                  </p>
                ) : full ? (
                  <p className="text-sm text-muted-foreground">You ranked {MOST_RANKED}, and that&apos;s the most. Take one out to add this one.</p>
                ) : (
                  <Button variant="outline" onClick={add}>
                    <Plus aria-hidden="true" /> Add to my ranking
                  </Button>
                )}
                <p role="status" className="sr-only">
                  {said}
                </p>
              </div>
            )}
            <PreviousNext label="One at a time" previous={neighbor(options[at - 1])} next={neighbor(options[at + 1])} />
          </PageCard>
          <div className="grid min-w-0 gap-6 lg:order-first">
            <section aria-labelledby="list" className="grid gap-2">
              <h2 id="list" className="font-heading text-lg font-semibold">
                {looking ? "Pitches" : "Pitches from your section"}
              </h2>
              {page.others.length === 0 && <p className="text-sm text-muted-foreground">{page.own ? "Nobody else pitched yet." : "Nobody pitched yet."}</p>}
              {pitches.length > 0 && <LinkRows>{pitches.map(rowOf)}</LinkRows>}
            </section>
            <section aria-labelledby="other-choices" className="grid gap-2">
              <h2 id="other-choices" className="font-heading text-lg font-semibold">
                Other choices
              </h2>
              <LinkRows>{options.filter(({ pitch }) => !pitch).map(rowOf)}</LinkRows>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
