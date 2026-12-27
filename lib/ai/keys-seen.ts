// Which of the router's keys someone on staff sees. An Admin sees all of them. Everyone else sees
// the ones they handle: of the fellows they look after, and with keys.staff those of staff and of nobody.
// The pages use this on the server, so the others never reach the browser.

import { can, fellowsOf, TRACKS, type Who } from "../permissions";
import type { CodeUse } from "./code-use";
import type { KeyHolder } from "./router-keys";
import type { RouterUsage } from "./router-usage";

export type KeysSeen = { /** Whether that's every key. */ all: boolean; /** What the page calls them. */ called: string; people: KeyHolder[]; sees: (routerId: string) => boolean };

/** Only right for someone whose keys are all of one track, or of both. A single permission can give someone others. */
function calledBy(who: Who): string {
  const tracks = TRACKS.filter((track) => can(who, fellowsOf(track))).length;
  return can(who, "keys.staff") || tracks === 0 ? "the keys you manage" : tracks === 1 ? "your track's keys" : "your tracks' keys";
}

/** `holders` is everyone, from listKeyHolders() for the same person. */
export function keysSeenBy(who: Who, holders: KeyHolder[]): KeysSeen {
  if (can(who, "use.everyone")) return { all: true, called: "every key", people: holders, sees: () => true };
  // Of someone else's fellow, or an alum, only the keys of a team they look after.
  const people = holders.flatMap((holder) => {
    if (holder.mine) return [holder];
    const teamKeys = holder.teamKeys?.filter(({ mine }) => mine) ?? [];
    return teamKeys.length > 0 ? [{ ...holder, keys: teamKeys.map(({ routerId }) => routerId), teamKeys }] : [];
  });
  const [theirs, linked] = [people, holders].map((list) => new Set(list.flatMap(({ keys }) => keys))) as [Set<string>, Set<string>];
  return { all: false, called: calledBy(who), people, sees: (routerId) => theirs.has(routerId) || (!linked.has(routerId) && can(who, "keys.staff")) };
}

/** What the Keys page lists. */
export const keysInWords = ({ all, called }: Pick<KeysSeen, "all" | "called">) => (all ? "Who has which key, and what it used this month." : `${called.charAt(0).toUpperCase()}${called.slice(1)}, and what each used this month.`);

export const codeUseSeen = (use: CodeUse, { sees }: KeysSeen): CodeUse => (use.state === "ok" ? { ...use, keys: use.keys.filter(({ id }) => sees(id)), models: use.models.filter(({ id }) => sees(id)) } : use);
export const usageSeen = (usage: RouterUsage, { sees }: KeysSeen): RouterUsage => (usage.state === "ok" ? { ...usage, rows: usage.rows.filter(({ keyId }) => sees(keyId)) } : usage);
