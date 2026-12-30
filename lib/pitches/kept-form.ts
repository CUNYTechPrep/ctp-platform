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
export const voteBoxes = z.strictObject({ picks: z.array(picked).max(MOST_RANKED), reason: words, teammates: words, work: z.array(z.enum(WORKS as [(typeof WORKS)[number]])), credit });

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

/** This page's copy. A browser can refuse to keep it, and then it's only on the page. */
export function formKeeper(key: string, store: () => Store = () => localStorage) {
  let ours: string | null = null;
  return {
    read: () => {
      try {
        ours = store().getItem(key);
        return ours;
      } catch {
        return null;
      }
    },
    keep(kept: KeptForm<unknown>) {
      try {
        const text = JSON.stringify(kept);
        store().setItem(key, text);
        ours = text;
      } catch {
        // It's still on the page.
      }
    },
    /** Leaves what another tab wrote there since. */
    drop() {
      try {
        if (ours !== null && store().getItem(key) === ours) store().removeItem(key);
        ours = null;
      } catch {
        // It isn't there either, then.
      }
    },
  };
}
