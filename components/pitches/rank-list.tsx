"use client";

import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useRef, useState } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { PageCard } from "@/components/ctp/page-card";
import { Button } from "@/components/ui/button";
import { leastRanked, MOST_RANKED, pickIsGone, placeInWords, type Picked } from "@/lib/pitches/rules";
import { addPick, isNow, type Option } from "@/lib/pitches/steps";

import { FieldError } from "./field";

/** After the list is on the page the way it is now. */
const focusSoon = (find: () => HTMLElement | null | undefined) => window.setTimeout(() => find()?.focus());

/** The title goes to where they can read all of it. */
function About({ option, readHref, preview = false }: { option: Option; readHref: (key: Picked) => string; /** The start of what it says, too. */ preview?: boolean }) {
  return (
    <div className="min-w-0 flex-1 wrap-anywhere">
      <AppLink href={readHref(option.key)} className="font-semibold underline-offset-4 hover:underline">
        {option.title}
      </AppLink>
      {option.by && <p className="text-sm text-muted-foreground">{option.by}{option.alone && ". They want to build it alone."}</p>}
      {option.changed && <p className="text-sm font-medium">Changed since you ranked it</p>}
      {(preview || !option.pitch) && (option.pitch?.problem || option.about) && <p className="line-clamp-2 text-sm text-muted-foreground">{option.pitch?.problem || option.about}</p>}
    </div>
  );
}

/** Puts choices in order with buttons, so it works the same by keyboard and on a phone. `id` gets the focus when something is wrong with it. */
export function RankList({ id, picks, options, disabled = false, error, readHref, onChange }: { id: string; /** In order. One that isn't an option anymore is an empty place. */ picks: readonly (Picked | null)[]; options: readonly Option[]; disabled?: boolean; error?: string | null; /** Where a choice can be read. */ readHref: (key: Picked) => string; onChange: (picks: (Picked | null)[]) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState<string | null>(null);
  const list = options.map(({ key }) => key);
  const least = leastRanked(list);
  const optionOf = (key: Picked | null) => options.find((option) => option.key === key) ?? null;
  const nameOf = (key: Picked | null) => optionOf(key)?.name ?? null;
  const rest = options.filter(({ key }) => !picks.includes(key));
  const left = least - picks.length;
  const button = (what: string, place: number) => box.current?.querySelector<HTMLElement>(`[data-${what}="${place}"]`);

  function move(from: number, by: -1 | 1) {
    const next = [...picks];
    [next[from], next[from + by]] = [next[from + by]!, next[from]!];
    onChange(next);
    setSaid(isNow(nameOf(picks[from]!) ?? "The empty place", from + by + 1));
    // The first one has no way up, and the last one no way down.
    const [same, other] = by === -1 ? ["up", "down"] : ["down", "up"];
    focusSoon(() => button(same!, from + by) ?? button(other!, from + by));
  }
  function remove(place: number) {
    onChange(picks.filter((_, index) => index !== place));
    setSaid(`${nameOf(picks[place]!) ?? "The empty place"} isn't in your ranking anymore.`);
    focusSoon(() => button("remove", Math.min(place, picks.length - 2)) ?? button("add", 0));
  }
  function add(key: Picked, index: number) {
    const next = addPick(picks, key, list);
    onChange(next.picks);
    setSaid(isNow(nameOf(key)!, next.place));
    focusSoon(() => button("add", Math.min(index, rest.length - 2)) ?? button("up", next.place - 1) ?? button("remove", next.place - 1));
  }

  return (
    <div ref={box} className="grid items-start gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
      <PageCard id="your-ranking" title="Your ranking" end={left > 0 ? `${picks.length} of ${least}` : `${picks.length} ranked`} who="Only you, your instructors and your track's staff see your ranking. Other fellows and your TA don't." main>
        <div id={id} tabIndex={-1} role="group" aria-labelledby="your-ranking" aria-describedby={[`${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ")} className="grid min-w-0 gap-3 outline-none">
          <p id={`${id}-hint`} className="text-sm text-muted-foreground">
            The one you want most goes first. Rank {least === options.length ? (least === 1 ? "the one choice there is" : `all ${least}`) : `at least ${least}`}{options.length > least && ", and more is better"}.
          </p>
          {picks.length > 0 && (
            <ol className="divide-y divide-border">
              {picks.map((key, place) => {
                const option = optionOf(key);
                const what = option?.name ?? `your ${placeInWords(place + 1)} choice, which is empty`;
                return (
                  <li key={key ?? `empty-${place}`} className="flex min-w-0 items-center gap-3 py-3">
                    <span aria-hidden="true" className="w-6 shrink-0 font-heading text-xl font-semibold tabular-nums">
                      {place + 1}
                    </span>
                    {option ? <About option={option} readHref={readHref} /> : <span className="min-w-0 flex-1 font-medium">Not on the list anymore. Add another choice, and it goes here.</span>}
                    <span className="flex shrink-0 gap-1.5">
                      {place > 0 && (
                        <Button type="button" variant="outline" size="icon" disabled={disabled} data-up={place} aria-label={`Move up ${what}`} onClick={() => move(place, -1)}>
                          <ArrowUp aria-hidden="true" />
                        </Button>
                      )}
                      {place < picks.length - 1 && (
                        <Button type="button" variant="outline" size="icon" disabled={disabled} data-down={place} aria-label={`Move down ${what}`} onClick={() => move(place, 1)}>
                          <ArrowDown aria-hidden="true" />
                        </Button>
                      )}
                      <Button type="button" variant="outline" size="icon" disabled={disabled} data-remove={place} aria-label={`Take out ${what}`} onClick={() => remove(place)}>
                        <X aria-hidden="true" />
                      </Button>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          {left > 0 && rest.length > 0 && !disabled && (
            <a href="#not-in-your-ranking" className="flex min-h-14 items-center gap-3 rounded-xl border-2 border-dashed border-primary px-3.5 font-semibold text-link outline-none hover:underline hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring">
              <span aria-hidden="true" className="w-6 shrink-0 font-heading text-xl text-muted-foreground tabular-nums">
                {picks.length + 1}
              </span>
              {picks.length === 0 ? "Add your first choice from the list" : `Add ${left === 1 ? "one" : left} more from the list`}
            </a>
          )}
          <FieldError id={id} error={error ?? undefined} />
          {/* Always there, so a screen reader hears it change. */}
          <p role="status" className={said ? "text-sm" : "sr-only"}>
            {said}
          </p>
        </div>
      </PageCard>
      {rest.length > 0 && (
        <section aria-labelledby="not-in-your-ranking" className="grid min-w-0 gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 id="not-in-your-ranking" className="scroll-mt-20 font-heading text-xl font-semibold">
              {picks.length === 0 ? "Start with your first choice" : "Not in your ranking"}
            </h2>
            <AppLink href={readHref(rest[0]!.key)} className="font-medium text-link underline underline-offset-4">
              Read them all
            </AppLink>
          </div>
          {picks.length >= MOST_RANKED && !pickIsGone(picks, list) ? (
            <p className="text-sm text-muted-foreground">You ranked {MOST_RANKED}, and that&apos;s the most. Take one out to add another.</p>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {rest.map((option, index) => (
                <li key={option.key} className="flex min-w-0 items-center gap-3 py-3">
                  <About option={option} readHref={readHref} preview />
                  <Button type="button" variant="outline" disabled={disabled} data-add={index} onClick={() => add(option.key, index)}>
                    <Plus aria-hidden="true" /> Add<span className="sr-only"> {option.name}</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
