// Work that isn't saved on the platform yet, the way this browser keeps it. It's
// written with every change and deleted once the save goes through, so it's only
// there when something went wrong. No server code, so the page can use it.

import { z } from "zod";

import { designAnswersSchema } from "./design-answers";
import type { DraftPatch } from "./draft-saver";
import { claimsSchema, safeClaims } from "./entry";
import { isEarlierTry } from "./save-id";

/** What wasn't saved, and where its saving had got to, so the next page can go on from there. */
export type Unsaved = { patch: DraftPatch; expectedUpdatedAt: string | null; name: string; tries: number; /** All of it went out with the last try, and only the answer is missing. */ sent: boolean };
export type KeptWork = Unsaved & { /** When it was last changed. */ at: string };

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const PREFIX = "ctp-work:";
/** Nobody comes back for it after this long, and it may be a shared computer. */
export const KEEP_DAYS = 30;

/** One for each fellow and problem, so someone else who signs in on this computer isn't shown it. */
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
export const writeWork = ({ patch, ...rest }: Unsaved, now: Date): string => JSON.stringify({ ...rest, patch: patch.claims ? { ...patch, claims: safeClaims(patch.claims) } : patch, at: now.toISOString() } satisfies KeptWork);

/** Whether it builds on what the platform has. If not, the work was changed somewhere else since. */
export const buildsOn = ({ expectedUpdatedAt, name, tries }: KeptWork, saved: { updatedAt: string | null; saveId: string | null }): boolean => expectedUpdatedAt === saved.updatedAt || isEarlierTry(saved.saveId, `${name}.${tries + 1}`);

/** Whether the platform got all of it after all, for example as the tab closed. */
export const wasSaved = ({ name, tries, sent }: KeptWork, saveId: string | null): boolean => sent && saveId === `${name}.${tries}`;

/** The part this kind of homework takes, or null when there is none. An instructor can change how a problem is answered. */
export function partFor({ language, code, body, claims, answers }: DraftPatch, kind: "code" | "drawing" | "entry" | "text"): DraftPatch | null {
  if (kind === "code") return code || language ? { ...(language && { language }), ...(code && { code }) } : null;
  if (kind === "drawing") return answers ? { answers } : null;
  if (kind === "entry") return claims ? { claims } : null;
  return body === undefined ? null : { body };
}

/** Deletes everyone's copies that are too old, and any that can't be read. */
export function dropOldWork(store: Store, now: Date) {
  const keys = Array.from({ length: store.length }, (_, index) => store.key(index)).filter((key) => key?.startsWith(PREFIX)) as string[];
  for (const key of keys) {
    const work = readWork(store.getItem(key));
    if (!work || now.getTime() - Date.parse(work.at) > KEEP_DAYS * 24 * 60 * 60 * 1_000) store.removeItem(key);
  }
}

/** This page's copy. A browser can refuse to keep it, for example because its storage is full or turned off. */
export function workKeeper(key: string, store: () => Store = () => localStorage, clock = () => new Date()) {
  /** Another tab can have the same problem open, and what it keeps there isn't ours to delete. */
  let ours: string | null = null;
  return {
    /** True when it's kept. Null means that there's nothing left to keep. */
    keep(work: Unsaved | null): boolean {
      try {
        if (work) {
          const text = writeWork(work, clock());
          store().setItem(key, text);
          ours = text;
          return true;
        }
        if (ours !== null && store().getItem(key) === ours) store().removeItem(key);
        ours = null;
      } catch {
        // Then it's only on the page, and the page says so.
      }
      return false;
    },
  };
}
