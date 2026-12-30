// Work that isn't saved on the platform yet, the way this browser keeps it. It's
// written with every change and deleted once the save goes through, so it's only
// there when something went wrong. No server code, so the page can use it.

import { z } from "zod";

import { designAnswersSchema } from "./design-answers";
import { newSaveName, type DraftPatch } from "./draft-saver";
import { claimsSchema, safeClaims } from "./entry";
import { setBeforeSessions } from "./kept-sessions";
import { repliesSchema } from "./questions";
import { isEarlierTry } from "./save-id";

/** What wasn't saved, and where its saving had got to, so the next page can go on from there. */
export type Unsaved = { patch: DraftPatch; expectedUpdatedAt: string | null; name: string; tries: number; /** All of it went out with the last try, and only the answer is missing. */ sent: boolean };
export type KeptWork = Unsaved & { /** When they last changed it, not when it was last tried. */ at: string };
/** One of the copies in the browser, with where it is and the text there. */
export type Copy = { key: string; stored: string; work: KeptWork };

export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const PREFIX = "ctp-work:";
/** Nobody comes back for it after this long, and it may be a shared computer. */
export const KEEP_DAYS = 30;

/** For each fellow and problem, so someone else who signs in on this computer isn't shown it. Every page that keeps work adds a name of its own. */
export const workKey = (userId: string, itemId: string) => `${PREFIX}${userId}:${itemId}`;

const keptSchema = z
  .object({
    patch: z
      .object({
        language: z.enum(["typescript", "python"]).optional(),
        code: z.object({ typescript: z.string().optional(), python: z.string().optional() }).strict().optional(),
        body: z.string().optional(),
        claims: claimsSchema.optional(),
        answers: designAnswersSchema.optional(),
        replies: repliesSchema.optional(),
      })
      .strict(),
    expectedUpdatedAt: z.iso.datetime().nullable(),
    name: z.string().min(1).max(40),
    tries: z.number().int().min(0),
    sent: z.boolean(),
    at: z.iso.datetime(),
  })
  .strict();

/** Null for whatever isn't kept work, because anything can be in a browser's storage. */
export function readWork(stored: string | null): KeptWork | null {
  try {
    return keptSchema.safeParse(JSON.parse(stored ?? "null")).data ?? null;
  } catch {
    return null;
  }
}

/** The work as text to store. Keys and passwords in an agent log are hidden here too. */
export const writeWork = ({ patch, ...rest }: KeptWork): string => JSON.stringify({ ...rest, patch: patch.claims ? { ...patch, claims: safeClaims(patch.claims) } : patch } satisfies KeptWork);

/** Whether it builds on what the platform has. If not, the work was changed somewhere else since. */
export const buildsOn = ({ expectedUpdatedAt, name, tries }: KeptWork, saved: { updatedAt: string | null; saveId: string | null }): boolean => expectedUpdatedAt === saved.updatedAt || isEarlierTry(saved.saveId, `${name}.${tries + 1}`);

/** Whether the platform got all of it after all, for example as the tab closed. */
export const wasSaved = ({ name, tries, sent }: KeptWork, saveId: string | null): boolean => sent && saveId === `${name}.${tries}`;

/** The part this kind of homework takes, or null when there is none. An instructor can change how a problem is answered. */
export function partFor({ language, code, body, claims, answers, replies }: DraftPatch, kind: "code" | "drawing" | "entry" | "questions" | "text"): DraftPatch | null {
  if (kind === "code") return code || language ? { ...(language && { language }), ...(code && { code }) } : null;
  if (kind === "drawing") return answers ? { answers } : null;
  if (kind === "questions") return replies ? { replies } : null;
  if (kind === "entry") return claims ? { claims } : null;
  return body === undefined ? null : { body };
}

export const keysWith = (store: Store, prefix: string) => Array.from({ length: store.length }, (_, index) => store.key(index)).filter((key) => key?.startsWith(prefix)) as string[];
const keysIn = (store: Store) => keysWith(store, PREFIX);

/** Every copy this browser has for one fellow and problem, the newest first. Two tabs can each have one. */
export function copiesOf(store: Store, userId: string, itemId: string): Copy[] {
  const start = workKey(userId, itemId);
  return keysIn(store)
    .filter((key) => key === start || key.startsWith(`${start}:`))
    .flatMap((key) => {
      const stored = store.getItem(key);
      const work = readWork(stored);
      return stored !== null && work ? [{ key, stored, work }] : [];
    })
    .sort((a, b) => b.work.at.localeCompare(a.work.at));
}

/** Deletes a copy, unless another tab wrote something newer there since. */
export function dropCopy(store: Store, { key, stored }: Copy) {
  if (store.getItem(key) === stored) store.removeItem(key);
}

/** Deletes everyone's copies that are too old, and any that can't be read. */
export function dropOldWork(store: Store, now: Date) {
  for (const key of keysIn(store)) {
    const work = readWork(store.getItem(key));
    if (!work || now.getTime() - Date.parse(work.at) > KEEP_DAYS * 24 * 60 * 60 * 1_000) store.removeItem(key);
  }
}

/**
 * This page's copy, under a key of its own. With one key for every tab, the copy of one would replace the copy of
 * another. `restored` is the copy this page goes on from, which goes once ours is there. A browser can refuse to keep
 * it, for example because its storage is full or turned off.
 */
export function workKeeper(start: string, restored?: Copy, store: () => Store = () => localStorage, clock = () => new Date(), newId = newSaveName) {
  const key = `${start}:${newId()}`;
  let ours: string | null = null;
  // Trying again isn't a change, so the date stays.
  let patch = restored && JSON.stringify(restored.work.patch);
  let at = restored?.work.at ?? "";
  return {
    /** True when it's kept. Null means that there's nothing left to keep. */
    keep(work: Unsaved | null): boolean {
      try {
        if (work) {
          const now = JSON.stringify(work.patch);
          if (now !== patch) at = clock().toISOString();
          patch = now;
          const text = writeWork({ ...work, at });
          setBeforeSessions(store(), key, text);
          ours = text;
        } else {
          store().removeItem(key);
          ours = null;
        }
        if (restored) dropCopy(store(), restored);
        return work !== null;
      } catch {
        // Then it's only on the page, and the page says so.
      }
      return false;
    },
    /** Whether it's still there. Another tab can have opened this problem, and gone on from our copy or deleted it. */
    has(): boolean {
      try {
        return ours !== null && store().getItem(key) === ours;
      } catch {
        return false;
      }
    },
  };
}
