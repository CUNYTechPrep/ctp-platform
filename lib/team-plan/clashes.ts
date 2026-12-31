// Features that get in each other's way: one waits for another that isn't done in time for it. The chart, the sprint of both teams and
// the staff's page all go by clashOf(). It's about features and teams, and stops nobody. Pure.

import { sameDay, shortDay, type Line, type TimelineFeature, type Wait } from "./timeline";

/** Late: it's over its own date and still open. */
export type Clash = "late" | "same day" | "after" | "no week";
type OnFeature = Wait & { by: Extract<Wait["by"], { is: "feature" }> };
export const onFeature = (wait: Wait): wait is OnFeature => wait.by.is === "feature";

/** Why a feature that waits can't be done in its own time. Null when the other one is due on an earlier day, or when the platform doesn't know when. A wait is only there while both are open. */
export function clashOf(wait: Wait): Clash | null {
  if (!onFeature(wait) || wait.blocked.due === null) return null;
  const { blocked: { due }, by } = wait;
  if (by.due === null) return "no week";
  if (by.state === "late") return "late";
  return sameDay(by.due, due) ? "same day" : by.due > due ? "after" : null;
}

/** One sentence about a clash. For someone on the team `you`, their own team is "you". */
export function clashLine(wait: Wait, you: string | null = null): Line | null {
  const clash = clashOf(wait);
  if (!clash || !onFeature(wait)) return null;
  const { blocked, by } = wait;
  const due = shortDay(blocked.due!);
  const when = {
    late: () => `. That's late: it was due ${shortDay(by.due!)}.`,
    "same day": () => `, and both are due ${due}.`,
    after: () => `, and that's due ${shortDay(by.due!)}, after this one on ${due}.`,
    "no week": () => ", and nobody planned that yet.",
  }[clash]();
  const title = { text: blocked.title, url: blocked.url };
  const start: Line["parts"] = you === null ? [title, { text: " can't start until " }] : [{ text: `${blocked.teamId === you ? "You" : blocked.team} can't start ` }, title, { text: " until " }];
  return { id: `${blocked.id}-${by.id}`, warn: true, parts: [...start, { text: by.teamId === you ? "you finish " : `${by.team} finishes ` }, { text: by.title, url: by.url }, { text: when }] };
}

/** One of the two features. `team` is null when it's the reader's own. */
export type InTheWay = { title: string; url: string; team: string | null };
export type PlanClash = { line: Line; is: Clash; /** When the one it waits for is due. Null when nobody planned it. */ due: Date | null; /** What to change, and who to ask. */ blocked: InTheWay; by: InTheWay };
/** What a sprint's plan says about features that wait. `waits` is for one of the team's that waits for something in a private repo: the platform can't tell when that's due. */
export type PlanClashes = { clashes: PlanClash[]; waits: Line[] };

/** For the team that waits and for the one it waits for, in the sprint that either feature is due in. */
export function clashesOf(waits: readonly Wait[], team: { id: string; /** Null for someone who only reads it. */ you: boolean }, { from, until }: { from: Date; until: Date }): PlanClashes {
  // By the day, because the other team's section can have its class at another time.
  const within = (at: Date | null) => at !== null && ((at > from && at <= until) || sameDay(at, until)) && !sameDay(at, from);
  const mine = waits.filter(({ blocked, by }) => (blocked.teamId === team.id && within(blocked.due)) || (by.is === "feature" && by.teamId === team.id && (within(by.due) || within(blocked.due))));
  const whose = ({ title, url, teamId, team: name }: { title: string; url: string; teamId: string; team: string }): InTheWay => ({ title, url, team: teamId === team.id ? null : name });
  return {
    clashes: inOrder(mine).flatMap((wait) => {
      const line = clashLine(wait, team.you ? team.id : null);
      return line && onFeature(wait) ? [{ line, is: clashOf(wait)!, due: wait.by.due, blocked: whose(wait.blocked), by: whose(wait.by) }] : [];
    }),
    waits: mine.flatMap(({ blocked, by }) => (by.is === "hidden" ? [{ id: `${blocked.id}-${by.team}`, warn: false, parts: [{ text: blocked.title, url: blocked.url }, { text: ` waits for something in the private repo of ${by.team}. The platform can't tell when that's due, so ask them.` }] }] : [])),
  };
}

const RANK: Record<Clash, number> = { late: 0, "same day": 1, after: 1, "no week": 1 };
/** The clashes first, the late ones before the others, and then by the day it's waited for. Something without one comes last. */
export function inOrder(waits: readonly Wait[]): Wait[] {
  const rank = (wait: Wait) => { const clash = clashOf(wait); return clash ? RANK[clash] : onFeature(wait) && wait.by.state === "late" ? 0 : 2; };
  const day = ({ by, blocked }: Wait) => ((by.is === "feature" ? by.due : null) ?? blocked.due)?.getTime() ?? Infinity;
  return [...waits].sort((a, b) => rank(a) - rank(b) || day(a) - day(b) || a.blocked.title.localeCompare(b.blocked.title));
}

/** What waits for what, in sentences. */
export function waitLines(waits: readonly Wait[]): Line[] {
  return inOrder(waits).map((wait) => {
    const clash = clashLine(wait);
    if (clash) return clash;
    const { blocked, by } = wait;
    const parts: Line["parts"] = [{ text: blocked.title, url: blocked.url }, { text: ` (${blocked.team}) waits for ` }];
    if (by.is === "hidden") parts.push({ text: `something in the private repo of ${by.team}.` });
    else if (by.is === "other") parts.push({ text: by.title, url: by.url }, { text: ", which isn't one of the features here." });
    else parts.push({ text: by.title, url: by.url }, { text: ` (${by.team})${by.due === null ? ", which nobody planned yet." : by.state === "late" ? `. That's late: it was due ${shortDay(by.due)}.` : `. That's due ${shortDay(by.due)}.`}` });
    return { id: `${blocked.id}-${by.is === "feature" ? by.id : by.is === "other" ? by.url : by.team}`, warn: by.is === "feature" && by.state === "late", parts };
  });
}

/** What's blocked between two of these teams, for the line of their app. */
export const between = (waits: readonly Wait[], teams: readonly string[]): Line[] =>
  inOrder(waits.filter((wait) => onFeature(wait) && wait.blocked.teamId !== wait.by.teamId && teams.includes(wait.blocked.teamId) && teams.includes(wait.by.teamId))).flatMap((wait) => clashLine(wait) ?? []);

/** When each feature that waits can start: on the day the last one it waits for is due. */
export function startsOf(waits: readonly Wait[]): Map<string, { at: Date; clash: boolean }> {
  const starts = new Map<string, { at: Date; clash: boolean }>();
  for (const wait of waits) {
    if (!onFeature(wait) || !wait.blocked.due) continue;
    const before = starts.get(wait.blocked.id);
    const clash = clashOf(wait) !== null;
    // Without a week it could be any day, so there's no room for the one that waits.
    const at = wait.by.due ?? wait.blocked.due;
    starts.set(wait.blocked.id, { at: before && before.at > at ? before.at : at, clash: clash || (before?.clash ?? false) });
  }
  return starts;
}
/** The features on the chart, each from the day it can start. `tight` has no room left before its own date. */
export function placed(features: readonly TimelineFeature[], waits: readonly Wait[]): (TimelineFeature & { clash: boolean; tight: boolean })[] {
  const starts = startsOf(waits);
  return features.map((feature) => {
    const start = starts.get(feature.id);
    const tight = start !== undefined && (start.at >= feature.due || sameDay(start.at, feature.due));
    return { ...feature, from: start && !tight && start.at > feature.from ? start.at : feature.from, clash: start?.clash ?? false, tight };
  });
}

export type Nudge = { /** When everything is due. */ all: Date; /** The class before that. */ by: Date; /** One to start with: what another feature waits for, if there is one. */ first: { title: string; url: string; waitedFor: boolean } };
type Week = { due: Date | null; features: readonly { number: number; title: string; url: string; done: boolean }[] };
/** For a sprint that's being planned: at least two features are open, and all of them are due at its last class. Null as soon as one is due at an earlier one. */
export function nudgeOf(weeks: readonly Week[], waits: readonly Wait[], team: string): Nudge | null {
  const held = weeks.flatMap(({ due, features }) => (due ? [{ due, features }] : [])).sort((a, b) => a.due.getTime() - b.due.getTime());
  const [last, before] = [held.at(-1), held.at(-2)];
  if (!last || !before || held.slice(0, -1).some(({ features }) => features.length > 0)) return null;
  const open = last.features.filter(({ done }) => !done);
  if (open.length < 2) return null;
  const isWaitedFor = ({ url }: { url: string }) => waits.some((wait) => onFeature(wait) && wait.by.teamId === team && wait.by.url === url);
  const waitedFor = open.find(isWaitedFor);
  const { title, url } = waitedFor ?? [...open].sort((a, b) => a.number - b.number)[0]!;
  return { all: last.due, by: before.due, first: { title, url, waitedFor: waitedFor !== undefined } };
}
