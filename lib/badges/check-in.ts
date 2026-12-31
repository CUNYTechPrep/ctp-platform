// When it's worth asking a fellow how it's going, for whoever teaches them. It isn't a score, the list isn't sorted by it, and a fellow never sees it. Pure.

import { DIMENSIONS } from "../homework/entry";
import { weeksInWords } from "../team-badges/board";
import { levelLabel } from "./badges";
import type { SprintOver } from "./ready";
import { unreadParts, type ToRead, type TowardNext } from "./toward";

/** The week of the last call to expect a move from the first level at. It says so from the class after it. */
const LAST_AT_FIRST = 10;

/** Someone who wrote twice running that no one helped them. `entries` are the ones they turned in. */
export function noOneTwice(entries: readonly { week: number; noOne: boolean }[]): boolean {
  const newest = [...entries].sort((a, b) => b.week - a.week).slice(0, 2);
  return newest.length === 2 && newest.every(({ noOne }) => noOne);
}

export const nothingAccepted = (weeks: number[]) => `Nothing was accepted in ${weeksInWords(weeks)}`;

/** Whether someone had nothing accepted in a sprint, with everything they turned in then answered. Until it is, the one to do something is whoever reads it. */
export function noneAccepted(weeks: readonly number[], entries: readonly ToRead[]): boolean {
  const its = entries.filter(({ week }) => weeks.includes(week));
  return unreadParts(its).length === 0 && !its.some(({ feedback }) => DIMENSIONS.some(({ id }) => feedback[id].feedback?.accepted));
}

export function checkIns({ toward, over, entries }: { toward: TowardNext | null; over: readonly SprintOver[]; entries: readonly { week: number; noOne: boolean }[] }): string[] {
  const last = over.at(-1)?.weeks;
  return [
    ...(noOneTwice(entries) ? ["They wrote twice in a row that no one helped them."] : []),
    ...(toward && last && toward.without.some((weeks) => weeks[0] === last[0]) ? [`${nothingAccepted(last)}.`] : []),
    ...(toward?.level === 1 && over.some(({ weeks }) => weeks.includes(LAST_AT_FIRST)) ? [`They're still at ${levelLabel(1)} after the Week ${LAST_AT_FIRST} call.`] : []),
  ];
}
