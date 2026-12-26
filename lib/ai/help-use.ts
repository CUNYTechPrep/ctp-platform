// What a fellow used of Claude's help, for their profile. Only for that fellow and
// staff, whatever the profile's visibility is. Anyone else gets null, and the page
// then says nothing about it.

import type { Db } from "../auth/store";
import { fellowPlace, loadHomeworkViewer } from "../homework/access";
import { loadLimitsToday, type DayLimit } from "../homework/limits-today";
import type { Role } from "../roles";
import type { CodeSpend, CodeUse } from "./code-use";
import { codeKeysOf } from "./router-keys";
import { loadOwnTokens } from "./token-use";
import type { HomeworkTokens } from "./tokens";

export type HelpUse = {
  /** Whether it's the reader's own. */
  own: boolean;
  limits: DayLimit[];
  tokens: HomeworkTokens[];
  /** Their own Claude Code keys. Null without one, "unavailable" without an answer from the router. */
  code: CodeSpend[] | "unavailable" | null;
};
type Reader = { id: string; roles: readonly Role[] };

export const maySeeHelpUse = (reader: Reader | null, fellowId: string) => reader !== null && (reader.id === fellowId || reader.roles.includes("STAFF"));

export async function loadHelpUse(db: Db, reader: Reader | null, fellowId: string, now: Date, readCodeUse: () => Promise<CodeUse>): Promise<HelpUse | null> {
  if (!maySeeHelpUse(reader, fellowId)) return null;
  const place = fellowPlace(await loadHomeworkViewer(db, { id: fellowId, githubLogin: null }, now));
  if (!place) return null;
  const [limits, tokens, mine] = await Promise.all([loadLimitsToday(db, fellowId, now), loadOwnTokens(db, place.cohortId, fellowId), codeKeysOf(db, fellowId)]);
  const use = mine.length > 0 ? await readCodeUse() : null;
  // Only their own keys go on to the page, never the list.
  const found = use?.state === "ok" ? use.keys.filter(({ id }) => mine.includes(id)) : [];
  const code = use && (found.length > 0 ? found : "unavailable");
  return { own: reader!.id === fellowId, limits, tokens, code };
}
