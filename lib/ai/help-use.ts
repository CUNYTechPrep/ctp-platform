// What a fellow used of Claude's help, for their dashboard and their private page. Only
// for that fellow, the staff who look after them, and Admins. Anyone else gets null, and the page then says nothing about it.

import type { Db } from "../auth/store";
import { fellowPlace, loadHomeworkViewer } from "../homework/access";
import { loadLimitsToday, type DayLimit } from "../homework/limits-today";
import { everyPart, limitsOf, perLimits, type CodeSpend, type CodeUse, type ModelKey } from "./code-use";
import { works } from "./key-dates";
import { keysOf, type KeyKind } from "./router-keys";
import { loadOwnTokens } from "./token-use";
import type { HomeworkTokens } from "./tokens";
import type { VoiceItem } from "./voice";
import { loadVoiceOf } from "./voice-use";
import { useSeenOf } from "../admin/scope";
import { can, type Who } from "../permissions";

export type HelpUse = {
  /** Whether it's the reader's own. */
  own: boolean;
  limits: DayLimit[];
  tokens: HomeworkTokens[];
  voice: VoiceItem[];
  /** Their own Claude Code keys. Null without one, "unavailable" without an answer from the router. */
  code: CodeSpend[] | "unavailable" | null;
  /** The same for their keys for the other models. */
  models: ModelKey[] | "unavailable" | null;
};
type Reader = { id: string } & Who;

const maySeeHelpUse = async (db: Db, reader: Reader | null, fellowId: string, now: Date) => reader !== null && (reader.id === fellowId || (can(reader, "help.view") && (await useSeenOf(db, reader, [fellowId], now)).has(fellowId)));

/** Whether loadHelpUse has anything for this reader, without loading it. */
export async function hasHelpUse(db: Db, reader: Reader | null, fellowId: string, now: Date): Promise<boolean> {
  return (await maySeeHelpUse(db, reader, fellowId, now)) && fellowPlace(await loadHomeworkViewer(db, { id: fellowId, githubLogin: null }, now)) !== null;
}

export async function loadHelpUse(db: Db, reader: Reader | null, fellowId: string, now: Date, readCodeUse: () => Promise<CodeUse>): Promise<HelpUse | null> {
  if (!(await maySeeHelpUse(db, reader, fellowId, now))) return null;
  const place = fellowPlace(await loadHomeworkViewer(db, { id: fellowId, githubLogin: null }, now));
  if (!place) return null;
  const [limits, tokens, voice, mine] = await Promise.all([loadLimitsToday(db, fellowId, now), loadOwnTokens(db, place.semesterId, fellowId), loadVoiceOf(db, place.semesterId, fellowId), keysOf(db, fellowId)]);
  const use = mine.length > 0 ? await readCodeUse() : null;
  // Only their own keys go on to the page, never the list.
  // Keys that share their limits spent the same budget, so they're one line.
  const own = <Key extends ModelKey>(keys: Key[]) => {
    const theirs = keys.flatMap((key) => { const mineToo = mine.find(({ routerId }) => routerId === key.id); return mineToo ? [{ ...key, name: mineToo.name ?? key.name }] : []; });
    return perLimits(theirs, now).map((key) => {
      const same = theirs.filter((other) => limitsOf(other) === limitsOf(key));
      if (same.length === 1) return key;
      // Each of them can work for other parts. One that's stopped spends nothing more.
      const counted = works(key, now) ? same.filter((other) => works(other, now)) : same;
      // Without the numbers of one of them the list isn't whole, and the page says that they aren't available.
      const parts = counted.every(({ parts }) => parts) ? everyPart(counted) : undefined;
      // One that only makes images has no limit on a prompt. When they differ, the shortest is true for all of them.
      const [prompt] = counted.flatMap(({ prompt }) => prompt ?? []).sort((a, b) => a.limit - b.limit);
      return { ...key, name: same.map(({ name }) => name).join(", "), can: [...new Set(counted.flatMap(({ can }) => can ?? []))], parts, prompt };
    });
  };
  const found = use?.state === "ok" ? { code: own(use.keys), models: own(use.models) } : { code: [], models: [] };
  const missing = (kind: KeyKind) => (mine.some((key) => key.kind === kind) ? "unavailable" : null);
  const code = found.code.length > 0 ? found.code : missing("CODE");
  const models = found.models.length > 0 ? found.models : missing("MODELS");
  return { own: reader!.id === fellowId, limits, tokens, voice, code, models };
}
