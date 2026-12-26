// What a fellow used of Claude's help, for their profile. Only for that fellow and
// staff, whatever the profile's visibility is. Anyone else gets null, and the page
// then says nothing about it.

import type { Db } from "../auth/store";
import { fellowPlace, loadHomeworkViewer } from "../homework/access";
import { loadLimitsToday, type DayLimit } from "../homework/limits-today";
import type { Role } from "../roles";
import type { CodeSpend, CodeUse } from "./code-use";
import { keyOf } from "./code-keys";
import { loadOwnTokens } from "./token-use";
import type { HomeworkTokens } from "./tokens";

export type HelpUse = {
  /** Whether it's the reader's own. */
  own: boolean;
  limits: DayLimit[];
  tokens: HomeworkTokens[];
  /** The one key that's theirs. Null without a key, "unavailable" without an answer from the router. */
  code: CodeSpend | "unavailable" | null;
};
type Reader = { id: string; roles: readonly Role[] };

export const maySeeHelpUse = (reader: Reader | null, fellowId: string) => reader !== null && (reader.id === fellowId || reader.roles.includes("STAFF"));

export async function loadHelpUse(db: Db, reader: Reader | null, fellowId: string, now: Date, readCodeUse: () => Promise<CodeUse>): Promise<HelpUse | null> {
  if (!maySeeHelpUse(reader, fellowId)) return null;
  const place = fellowPlace(await loadHomeworkViewer(db, { id: fellowId, githubLogin: null }, now));
  if (!place) return null;
  const [limits, tokens, keyId] = await Promise.all([loadLimitsToday(db, fellowId, now), loadOwnTokens(db, place.cohortId, fellowId), keyOf(db, fellowId)]);
  const use = keyId ? await readCodeUse() : null;
  // Only their own key goes on to the page, never the list.
  const code = use && ((use.state === "ok" && use.keys.find(({ id }) => id === keyId)) || "unavailable");
  return { own: reader!.id === fellowId, limits, tokens, code };
}
