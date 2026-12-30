// The features of several teams on one timeline: from the start of the sprint they're planned in to the class they're due by, and which
// one waits for which. It's about features and teams, and never says who does something. Pure, for the page and what loads it.

export type FeatureState = "done" | "late" | "open";
export const STATE_WORDS: Record<FeatureState, string> = { done: "Done", late: "Late", open: "Open" };

export type TimelineFeature = { /** Its repo and number. */ id: string; number: number; title: string; url: string; week: number; from: Date; due: Date; state: FeatureState };
/** `private` is another team's private repo, and `none` a team without the app on its repo, like a partner's. */
export type TimelineTeam = { id: string; name: string; is: "shown" | "private" | "none"; features: TimelineFeature[]; /** How many planned features have no week yet. */ unplaced: number };

type Named = { title: string; url: string; team: string; teamId: string };
/** One feature that's open and waits for something that's open too. */
export type Wait = {
  blocked: Named & { id: string; due: Date | null };
  /** `hidden` is something in another team's private repo, and `other` an issue that isn't in the chart. */
  by: ({ is: "feature"; id: string; due: Date | null; state: FeatureState } & Named) | { is: "other"; title: string; url: string } | { is: "hidden"; team: string };
};
export type TimelineSprint = { sprint: number; from: Date; until: Date };
export type Timeline = { sprints: TimelineSprint[]; now: Date; teams: TimelineTeam[]; waits: Wait[] };

export const stateOf = (closed: Date | null, due: Date, now: Date): FeatureState => (closed ? "done" : due <= now ? "late" : "open");

/** Which part of the semester the page shows. */
export type Span = "near" | "all";
/** The sprint that's on and the one after it, or all of them. Before the first one and after the last, the nearest two. */
export function spanOf(sprints: readonly TimelineSprint[], span: Span, now: Date): { from: Date; until: Date; sprints: TimelineSprint[] } | null {
  if (sprints.length === 0) return null;
  const at = sprints.findIndex(({ until }) => until > now);
  const start = Math.max(0, Math.min(at < 0 ? sprints.length : at, sprints.length - 2));
  const shown = span === "all" ? [...sprints] : sprints.slice(start, start + 2);
  return { from: shown[0]!.from, until: shown.at(-1)!.until, sprints: shown };
}

export type Bar<F = TimelineFeature> = F & { /** In percent of the width. */ left: number; width: number; lane: number };
/** Puts features next to each other where there's room, the ones that are due first at the top. One outside the span isn't in it. */
export function barsOf<F extends TimelineFeature>(features: readonly F[], { from, until }: { from: Date; until: Date }): Bar<F>[] {
  const across = (at: Date) => Math.min(100, Math.max(0, ((at.getTime() - from.getTime()) / (until.getTime() - from.getTime())) * 100));
  const ends: number[] = [];
  return [...features]
    .filter((one) => one.due > from && one.from < until)
    .sort((a, b) => a.from.getTime() - b.from.getTime() || a.due.getTime() - b.due.getTime() || a.number - b.number)
    .map((one) => {
      const [left, right] = [across(one.from), across(one.due)];
      const free = ends.findIndex((end) => end <= left + 0.01);
      const lane = free < 0 ? ends.length : free;
      ends[lane] = right;
      return { ...one, left, width: right - left, lane };
    });
}

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
const FULL_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
export const shortDay = (at: Date) => DAY.format(at);
/** In New York, because two sections have class at different times of a day. */
export const sameDay = (a: Date, b: Date) => FULL_DAY.format(a) === FULL_DAY.format(b);
/** A sentence of clashes.ts. */
export type Line = { id: string; /** It gets in the way now. */ warn: boolean; /** A piece with an address is a link. */ parts: { text: string; url?: string }[] };

/** One sentence for a team, above its features in words. */
export function teamWords({ is, features, unplaced }: TimelineTeam): string {
  if (is === "private") return "Its repo is private, so its features stay with the team.";
  if (is === "none") return "Its repo doesn't have CTP's GitHub app, so there's nothing to show.";
  const count = (state: FeatureState) => features.filter((one) => one.state === state).length;
  const placed = features.length === 0 ? "Nothing planned with a week yet." : `${count("done")} of ${features.length} ${features.length === 1 ? "feature" : "features"} done${count("late") > 0 ? `, ${count("late")} late` : ""}.`;
  return unplaced > 0 ? `${placed} ${unplaced} more without a week.` : placed;
}
