// A note about a team that isn't saved yet, the way this browser keeps it: for each account, team and week. It's gone once the note is saved, when
// they sign out, and after a week. Nobody else sees it before it's saved.

import { z } from "zod";

import { DRAFTS, draftKeys, type Store } from "./forget-drafts";
import { MAX_FOLLOW_UP, MAX_NOTE, WORRIES } from "./notes";

const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

const schema = z.object({ worry: z.union(WORRIES.map((one) => z.literal(one))).nullable(), text: z.string().max(MAX_NOTE), followUp: z.string().max(MAX_FOLLOW_UP), /** The version of their note it changes. */ seen: z.string().nullable(), at: z.number() }).strict();
export type Draft = z.infer<typeof schema>;

export const draftKey = (userId: string, teamId: string, week: number) => `${DRAFTS}${userId}:${teamId}:${week}`;

/** Null for whatever isn't a draft, because anything can be in a browser's storage. */
export function readDraft(stored: string | null, now = Date.now()): Draft | null {
  try {
    const draft = schema.safeParse(JSON.parse(stored ?? "null")).data;
    return draft && now - draft.at < KEEP_MS ? draft : null;
  } catch {
    return null;
  }
}

/** Deletes everyone's drafts that are too old, and any that can't be read. */
export const dropOldDrafts = (store: Store, now = Date.now()) => draftKeys(store).filter((key) => !readDraft(store.getItem(key), now)).forEach((key) => store.removeItem(key));
