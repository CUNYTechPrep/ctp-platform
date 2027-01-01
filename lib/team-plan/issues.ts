// The issues of a sprint in one list, for Your team while it's on: what needs someone first, and what's done last. It's about the work, and counts nobody. Pure.

import type { PlanClash, PlanClashes } from "./clashes";
import type { SprintFeature, SprintWork } from "./sprint";

/** Late: its class was already. Blocked: it waits for something that isn't done in time for it. */
export type IssueIs = "late" | "blocked" | "open" | "done";
export type SprintIssue = SprintFeature & { due: Date | null; is: IssueIs; /** What it waits for. */ waitsFor: PlanClash[]; /** Another team's that waits for this one. */ holdsUp: PlanClash[] };
export type SprintIssues = { issues: SprintIssue[]; /** What waits for what, and isn't about one of them. */ rest: PlanClashes };

/** A pull request of it has no review yet. */
const inReview = ({ is, pulls }: SprintIssue) => is === "open" && pulls.some(({ waits }) => /no review yet/i.test(waits));
const rank = (one: SprintIssue) => ({ late: 0, blocked: 1, open: inReview(one) ? 2 : one.nobody ? 3 : 4, done: 5 })[one.is];

export function issuesOf({ weeks }: SprintWork, { clashes, waits }: PlanClashes): SprintIssues {
  const issues = weeks.flatMap(({ due, features, others }) =>
    [...features, ...others].map((feature): SprintIssue => {
      const waitsFor = feature.done ? [] : clashes.filter(({ blocked }) => blocked.team === null && blocked.url === feature.url);
      const holdsUp = feature.done ? [] : clashes.filter(({ by, blocked }) => blocked.team !== null && by.url === feature.url);
      return { ...feature, due, is: feature.done ? "done" : feature.late ? "late" : waitsFor.length > 0 ? "blocked" : "open", waitsFor, holdsUp };
    }),
  );
  const shown = new Set(issues.flatMap(({ waitsFor, holdsUp }) => [...waitsFor, ...holdsUp]));
  return {
    issues: issues.sort((a, b) => rank(a) - rank(b) || (a.due?.getTime() ?? Infinity) - (b.due?.getTime() ?? Infinity) || a.number - b.number),
    rest: { clashes: clashes.filter((clash) => !shown.has(clash)), waits },
  };
}

const WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const inWords = (count: number) => WORDS[count] ?? String(count);
const LIST = new Intl.ListFormat("en");
/** What needs someone, in one sentence that starts with how many. Null when nothing does. Each issue counts once, by what's most in the way. */
export function needsSomeone(issues: readonly SprintIssue[]): { start: string; rest: string } | null {
  const count = (which: (one: SprintIssue) => boolean) => issues.filter(which).length;
  const kinds = [
    { count: count(({ is }) => is === "late"), one: "is late", more: "are late" },
    { count: count(({ is }) => is === "blocked"), one: "is blocked", more: "are blocked" },
    { count: count(inReview), one: "waits for a review", more: "wait for a review" },
    { count: count((one) => one.is === "open" && one.nobody && !inReview(one)), one: "has nobody yet", more: "have nobody yet" },
  ].filter((kind) => kind.count > 0);
  const all = kinds.reduce((sum, kind) => sum + kind.count, 0);
  if (kinds.length === 0) return null;
  const [only, ...others] = kinds;
  if (others.length === 0) return { start: "", rest: `${inWords(all)} ${all === 1 ? only!.one : only!.more}.` };
  return { start: `${inWords(all)} need someone:`, rest: ` ${LIST.format(kinds.map((kind) => `${inWords(kind.count).toLowerCase()} ${kind.count === 1 ? kind.one : kind.more}`))}.` };
}
