// What someone typed for a pitch or a vote and didn't save, the way this browser keeps it. It's written with every
// change and deleted once it's saved. It never goes to the platform by itself. No server code, so the page can use it.

import { z } from "zod";

import { KEEP_DAYS, keysWith, type Store } from "../homework/kept-work";
import { CREDITS, MOST_RANKED, WORKS, type Picked } from "./rules";

const PREFIX = "ctp-pitch:";
export type Part = "pitch" | "vote";
/** For each fellow, so someone else who signs in on this computer isn't shown it. */
export const formKey = (userId: string, itemId: string, part: Part) => `${PREFIX}${userId}:${itemId}:${part}`;

const words = z.string().max(5_000);
const picked = z.custom<Picked>((value) => typeof value === "string" && value.length < 60).nullable();
const credit = z.enum(CREDITS as [(typeof CREDITS)[number]]).nullable();
/** What's in the boxes, so half of it can be missing. */
export const pitchBoxes = z.strictObject({ title: words, problem: words, audience: words, canDo: z.array(words).length(3), solo: z.boolean(), lookingFor: words, credit });
export const voteBoxes = z
  .strictObject({ picks: z.array(picked).max(MOST_RANKED), reason: words, teammates: words.optional(), work: z.array(z.enum(WORKS as [(typeof WORKS)[number]])), credit })
  // What someone typed there before the question went away has no box anymore.
  .transform(({ teammates: _gone, ...boxes }) => boxes);
export type VoteBoxes = z.output<typeof voteBoxes>;

/** `from` is the save it builds on, or null when nothing was saved yet. `until` is when rankings close, or null without a date. */
export type KeptForm<Boxes> = { at: string; from: string | null; until: string | null; boxes: Boxes };

/** Null for whatever isn't one, and for what's too old, because it may be a shared computer. */
export function readForm<Boxes>(stored: string | null, boxes: z.ZodType<Boxes>, now: Date): KeptForm<Boxes> | null {
  try {
    const kept = z.strictObject({ at: z.iso.datetime(), from: z.string().nullable(), until: z.iso.datetime().nullable(), boxes }).safeParse(JSON.parse(stored ?? "null")).data ?? null;
    return kept && now.getTime() - Date.parse(kept.at) <= KEEP_DAYS * 24 * 60 * 60 * 1_000 ? (kept as KeptForm<Boxes>) : null;
  } catch {
    return null;
  }
}

/**
 * Deletes everyone's that are too old, that can't be read, or that nobody can save anymore because rankings closed. The page of one
 * homework knows whether votes are open now for whoever is signed in, also after the date changed. Someone else can be in another section.
 */
export function dropOldForms(store: Store, now: Date, here?: { userId: string; itemId: string; open: boolean }) {
  for (const key of keysWith(store, PREFIX)) {
    const part = key.split(":").at(-1);
    const boxes: z.ZodType<unknown> | null = part === "pitch" ? pitchBoxes : part === "vote" ? voteBoxes : null;
    const kept = boxes && readForm(store.getItem(key), boxes, now);
    const open = here && key.startsWith(`${PREFIX}${here.userId}:${here.itemId}:`) ? here.open : !kept?.until || Date.parse(kept.until) > now.getTime();
    if (!kept || !open) store.removeItem(key);
  }
}

/** The same words, apart from spaces around them. */
export const sameWords = (a: unknown, b: unknown) => {
  const text = (value: unknown) => JSON.stringify(value, (_key, part: unknown) => (typeof part === "string" ? part.trim() : part));
  return text(a) === text(b);
};

/** What a browser refused to keep, for as long as the tab is open. So the next step of a ranking still has it. */
const onlyHere = new Map<string, string>();

/** This page's copy. A browser can refuse to keep it, and then it's gone once the tab closes. */
export function formKeeper(key: string, store: () => Store = () => localStorage) {
  let ours: string | null = null;
  return {
    read: () => {
      try {
        ours = onlyHere.get(key) ?? store().getItem(key);
      } catch {
        ours = null;
      }
      return ours;
    },
    keep(kept: KeptForm<unknown>) {
      const text = JSON.stringify(kept);
      ours = text;
      try {
        store().setItem(key, text);
        onlyHere.delete(key);
      } catch {
        onlyHere.set(key, text);
      }
    },
    /** Leaves what another tab wrote there since. */
    drop() {
      const mine = ours;
      ours = null;
      onlyHere.delete(key);
      try {
        if (mine !== null && store().getItem(key) === mine) store().removeItem(key);
      } catch {
        // It isn't there either, then.
      }
    },
  };
}
