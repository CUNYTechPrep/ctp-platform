"use client";

import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { MOST_RANKED, placeInWords, type Picked } from "@/lib/pitches/rules";

import { FieldError } from "./field";

export type Option = { key: Picked; name: string };

/** After the list is on the page the way it is now. */
const focusSoon = (find: () => HTMLElement | null | undefined) => window.setTimeout(() => find()?.focus());

/** Puts choices in order with buttons, so it works the same by keyboard and on a phone. */
export function RankList({ id, picks, options, least, disabled, error, onChange }: { id: string; /** In order. One that isn't an option anymore is an empty place. */ picks: readonly (Picked | null)[]; options: readonly Option[]; least: number; disabled: boolean; error?: string; onChange: (picks: (Picked | null)[]) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState<string | null>(null);
  const nameOf = (key: Picked | null) => options.find((option) => option.key === key)?.name ?? null;
  const rest = options.filter(({ key }) => !picks.includes(key));
  const button = (what: string, place: number) => box.current?.querySelector<HTMLElement>(`[data-${what}="${place}"]`);

  function move(from: number, by: -1 | 1) {
    const next = [...picks];
    [next[from], next[from + by]] = [next[from + by]!, next[from]!];
    onChange(next);
    setSaid(`${nameOf(picks[from]!) ?? "The empty place"} is your ${placeInWords(from + by + 1)} choice now.`);
    // The first one has no way up, and the last one no way down.
    const [same, other] = by === -1 ? ["up", "down"] : ["down", "up"];
    focusSoon(() => (button(same!, from + by) ?? button(other!, from + by)));
  }
  function remove(place: number) {
    onChange(picks.filter((_, index) => index !== place));
    setSaid(`${nameOf(picks[place]!) ?? "The empty place"} isn't in your ranking anymore.`);
    focusSoon(() => button("remove", Math.min(place, picks.length - 2)) ?? button("add", 0));
  }
  function add(key: Picked, index: number) {
    // An empty place is filled first, because that's the one they have to fill.
    const empty = picks.findIndex((one) => nameOf(one) === null);
    const at = empty === -1 ? picks.length : empty;
    onChange(empty === -1 ? [...picks, key] : picks.map((one, place) => (place === empty ? key : one)));
    setSaid(`${nameOf(key)} is your ${placeInWords(at + 1)} choice now.`);
    focusSoon(() => button("add", Math.min(index, rest.length - 2)) ?? button("up", at) ?? button("remove", at));
  }

  return (
    <div ref={box} id={id} tabIndex={-1} role="group" aria-labelledby={`${id}-label`} aria-describedby={[`${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ")} className="grid min-w-0 gap-4 outline-none">
      <div className="grid gap-2">
        <h3 id={`${id}-label`} className="font-medium">
          Your ranking
        </h3>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          The one you want most goes first. Rank {least === options.length ? (least === 1 ? "the one choice there is" : `all ${least}`) : `at least ${least}`}{options.length > least && ", and more is better"}.
        </p>
        {picks.length > 0 && (
          <ol className="divide-y divide-border rounded-lg border border-border bg-card">
            {picks.map((key, place) => {
              const name = nameOf(key);
              const what = name ?? `your ${placeInWords(place + 1)} choice, which is empty`;
              return (
                <li key={key ?? `empty-${place}`} className="flex min-w-0 items-center gap-3 px-3 py-2">
                  <span aria-hidden="true" className="w-5 shrink-0 text-right font-medium tabular-nums">
                    {place + 1}
                  </span>
                  <span className="min-w-0 flex-1 wrap-anywhere">{name ?? <span className="font-medium">Not on the list anymore. Add another choice, and it goes here.</span>}</span>
                  <span className="flex shrink-0">
                    {place > 0 && (
                      <Button type="button" variant="ghost" size="icon" disabled={disabled} data-up={place} aria-label={`Move up ${what}`} onClick={() => move(place, -1)}>
                        <ArrowUp aria-hidden="true" />
                      </Button>
                    )}
                    {place < picks.length - 1 && (
                      <Button type="button" variant="ghost" size="icon" disabled={disabled} data-down={place} aria-label={`Move down ${what}`} onClick={() => move(place, 1)}>
                        <ArrowDown aria-hidden="true" />
                      </Button>
                    )}
                    <Button type="button" variant="ghost" size="icon" disabled={disabled} data-remove={place} aria-label={`Take out ${what}`} onClick={() => remove(place)}>
                      <X aria-hidden="true" />
                    </Button>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <FieldError id={id} error={error} />
        <p role="status" className="sr-only">
          {said}
        </p>
      </div>
      {rest.length > 0 && (
        <div className="grid gap-2">
          <h3 className="font-medium">{picks.length === 0 ? "Start with your first choice" : "Not in your ranking"}</h3>
          {picks.length >= MOST_RANKED && picks.every((key) => nameOf(key) !== null) ? (
            <p className="text-sm text-muted-foreground">You ranked {MOST_RANKED}, and that&apos;s the most. Take one out to add another.</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border bg-card">
              {rest.map(({ key, name }, index) => (
                <li key={key} className="flex min-w-0 items-center gap-3 px-3 py-2">
                  <span className="min-w-0 flex-1 wrap-anywhere">{name}</span>
                  <Button type="button" variant="outline" size="sm" disabled={disabled} data-add={index} onClick={() => add(key, index)}>
                    <Plus aria-hidden="true" /> Add<span className="sr-only"> {name}</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
