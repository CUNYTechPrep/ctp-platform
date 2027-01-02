// A sprint of a team: what it plans, what it says looking back, and closing it. The TPM leads, and it's about the team and never about a person.
// Finishing it only stops changes to what's written here, its roles and its standup notes. A sprint that nobody finished ends all the same. Pure, for the page and the routes.

import { z } from "zod";

import { EARLY } from "../attendance/marks";
import type { OtherWork, PlannedFeature, RepoWork } from "../team-badges/milestones";
import { LIVE_NAME } from "./live";
import { pointsIn, type Size } from "./sizes";
import { sortPlan, standupWords, waitingOn } from "./rules";

export type PlanFeature = { number: number; title: string; url: string; done: boolean };
type Classes = readonly { week: number; startsAt: Date }[];

/** What the page shows of a sprint: a form before it starts, the work while it's on, and a locked page once someone finished it. */
export type Stage = "plan" | "progress" | "finished";
/** It starts when the team says so, or by itself (startedByItself). Its last class doesn't finish it, because the retro comes after that. */
export const stageOf = ({ startedAt, closedAt }: { startedAt: Date | null; closedAt: Date | null }, byItself: boolean): Stage => (closedAt ? "finished" : startedAt || byItself ? "progress" : "plan");

export const MAX_SPRINT_TEXT = 500;
export const SPRINT_CLOSED = "This sprint is finished and locked. CTP staff can open it again.";
export const SPRINT_PARTS = {
  plan: [
    { id: "goal", name: "Goal", hint: "What works at the end that doesn't work now?" },
    { id: "away", name: "Who's away", hint: "Names and days. Leave out why." },
    { id: "waitsOn", name: "Waiting on another team", hint: "What you need, from which team, and by when." },
  ],
  retro: [
    { id: "wentWell", name: "What went well", hint: "Something you want to keep doing." },
    { id: "change", name: "What to change", hint: "About how you work, not about who." },
    { id: "tryNext", name: "One thing to try", hint: "It shows up in the next sprint's plan." },
  ],
} as const;
export type SprintPart = keyof typeof SPRINT_PARTS;
export type SprintText<P extends SprintPart = SprintPart> = Record<(typeof SPRINT_PARTS)[P][number]["id"], string>;
/** What's written down of one part, by whom. `by` is null for a writer whose account is gone. */
export type Written = { text: Record<string, string>; at: string; by: string | null };

const box = z.string().max(MAX_SPRINT_TEXT).transform((text) => text.trim());
const where = { teamId: z.string().min(1).max(64), sprint: z.number().int().min(1).max(20), /** The TPM isn't there, so someone else does it. */ standIn: z.boolean() };
/** `seen` is when the version on the page was saved. */
export const sprintTextSchema = z.discriminatedUnion("part", [
  z.object({ ...where, part: z.literal("plan"), seen: z.iso.datetime().nullable(), text: z.object({ goal: box, away: box, waitsOn: box }) }),
  z.object({ ...where, part: z.literal("retro"), seen: z.iso.datetime().nullable(), text: z.object({ wentWell: box, change: box, tryNext: box }) }),
]);
export type SprintTextChange = z.infer<typeof sprintTextSchema>;
export const MAX_NORTH_STAR = 140;
/** `seen` is when the one on the page was saved. */
export const northStarSchema = z.strictObject({ teamId: where.teamId, text: z.string().trim().max(MAX_NORTH_STAR, `Keep it to one sentence, up to ${MAX_NORTH_STAR} characters.`).regex(/^[^\r\n]*$/, "Keep it to one line."), seen: z.iso.datetime().nullable() });
export type NorthStarChange = z.infer<typeof northStarSchema>;
export const sprintStepSchema = z.object({ ...where, step: z.enum(["start", "finish"]), /** For a finish: the retro that they looked at. */ retro: z.object({ wentWell: box, change: box, tryNext: box }).optional() });
export const reopenSprintSchema = z.object({ teamId: where.teamId, sprint: where.sprint });

type WaitingPull = { number: number; url: string; /** "No review yet" */ waits: string };
/** `nobody` says that no one is assigned to it on GitHub yet. `who` has the names of the ones on the team who are, for whoever may read who has what of it. */
/** `member` is null for someone who isn't on the team, or whose GitHub account we don't know. */
export type Doer = { member: string | null; name: string };
export type SprintFeature = PlanFeature & { week: number; size: Size | null; late: boolean; nobody: boolean; who: Doer[]; /** Open pull requests that say they close it. */ pulls: WaitingPull[]; /** What it is when it isn't a feature: "bug". */ kind?: string; /** The instructor codes it in class. */ live?: boolean };
export type SprintWork = {
  url: string;
  weeks: { week: number; due: Date | null; /** Its milestone on GitHub. Null while nobody made it there. */ url: string | null; features: SprintFeature[]; /** What else is in the sprint, like a bug or live coding. The points left and the badges are only about features. */ others: SprintFeature[] }[];
  /** Pull requests that close none of its features. `for` says that it closes one that's done, or an issue that isn't in this sprint. `by` is whoever on the team opened it, only when it isn't for one of this sprint's. */
  also: { number: number; title: string; url: string; waits: string; by: Doer | null; for: "done" | "other" | null }[];
  /** What the team may do later: open, and left from an earlier sprint, without a week, or with one that nobody plans yet. */
  backlog: (PlanFeature & { size: Size | null; /** "Left from Sprint 1", or that someone else opened it. */ note: string | null; /** Like at a SprintFeature. */ kind?: string })[];
  burndown: Burndown | null;
  /** GitHub has issues in these weeks that the platform can't see yet. */
  unseen: boolean;
};

const upper = (words: string) => `${words[0]!.toUpperCase()}${words.slice(1)}`;
const show = ({ number, title, url, done }: PlanFeature): PlanFeature => ({ number, title, url, done });

/** What the repo says about the weeks of a sprint. `kept` has the sizes from when it was finished. `upTo` is the last week that's planned now: someone can set a later one on GitHub, and here it's in the Backlog. So is what's still open from a week before the sprint. */
export function sprintWork({ url, plans, features: all, others: rest, pulls }: RepoWork, weeks: readonly number[], classes: Classes, now: Date, { kept = new Map(), upTo = weeks.at(-1)!, leftFrom = (week) => `Left from Week ${week}`, outside = new Set(), who = () => [] }: { kept?: ReadonlyMap<number, Size | null>; upTo?: number; /** Says which sprint a week was in. */ leftFrom?: (week: number) => string; /** Issues that someone outside the team opened, by number (writers.ts). */ outside?: ReadonlySet<number>; /** The ones GitHub says have it. */ who?: (assigneeIds: readonly string[]) => Doer[] } = {}): SprintWork {
  // Live coding isn't the team's own work, so it's in the sprint without being one of its features.
  const features = all.filter(({ live }) => !live);
  const others: OtherWork[] = [...rest, ...all.filter(({ live }) => live).map((one) => ({ ...one, assigneeIds: [], kind: null }))];
  const startOf = (week: number) => classes.find((one) => one.week === week)?.startsAt ?? null;
  const isLate = (week: number) => (startOf(week) ?? now) < now;
  const open = pulls.filter(({ closed }) => closed === null);
  const sizeOf = ({ number, size }: Pick<PlannedFeature, "number" | "size">) => (kept.has(number) ? kept.get(number)! : size);
  const sizes = new Map(features.map((feature) => [feature.number, sizeOf(feature)]));
  const waits = (pull: (typeof open)[number]) => upper(waitingOn(pull).join(", ") || "reviewed, and not approved yet");
  const kindOf = ({ kind }: Pick<OtherWork, "kind">) => (kind === null ? {} : { kind });
  const inSprint = (one: PlanFeature & { assigneeIds: string[]; live?: boolean }, week: number, size: Size | null): SprintFeature => ({ ...show(one), week, size, late: !one.done && isLate(week), ...(one.live ? { live: true, nobody: false, who: [{ member: null, name: LIVE_NAME }] } : { nobody: one.assigneeIds.length === 0, who: who(one.assigneeIds) }), pulls: one.done ? [] : open.filter(({ closing }) => closing.includes(one.number)).map((pull) => ({ number: pull.number, url: pull.url, waits: waits(pull) })) });
  const its = weeks.map((week) => ({
    week,
    due: startOf(week),
    url: plans.get(week)?.url ?? null,
    features: (plans.get(week)?.features ?? []).map((one) => inSprint(one, week, sizes.get(one.number) ?? null)),
    others: others.filter((one) => one.week === week).map((one) => ({ ...inSprint(one, week, sizeOf(one)), ...kindOf(one) })),
  }));
  // One that's done doesn't show its pull requests, so one that's still open is on its own.
  const inIt = new Set(its.flatMap((week) => [...week.features, ...week.others].map(({ number }) => number)));
  const forWhat = (closing: readonly number[]) => (closing.some((number) => inIt.has(number)) ? "done" : closing.length > 0 ? "other" : null);
  const shown = new Set(its.flatMap((week) => [...week.features, ...week.others].filter(({ done }) => !done).map(({ number }) => number)));
  /** What a sprint didn't finish goes back by itself from its class on, and from when the team can plan the next sprint there. Nothing changes on GitHub. */
  const isLeft = ({ week }: { week: number | null }) => week !== null && week < weeks[0]! && (/** Without that class it's the next one. */ classes.find((one) => one.week >= week)?.startsAt.getTime() ?? Infinity) - EARLY <= now.getTime();
  /** Where one in the Backlog comes from, and whether it's for live coding. */
  const noteOn = (one: { number: number; week: number | null; live?: boolean }) => {
    const from = isLeft(one) ? leftFrom(one.week!) : outside.has(one.number) ? "From outside your team" : null;
    return one.live ? (from ? `${from}, for live coding` : "For live coding") : from;
  };
  const rank = (one: { week: number | null }) => (isLeft(one) ? one.week! : one.week === null ? 200 : 100 + one.week);
  return {
    url,
    weeks: its,
    also: open.filter(({ closing }) => !closing.some((number) => shown.has(number))).sort((a, b) => a.number - b.number).map((pull) => ({ number: pull.number, title: pull.title, url: pull.url, waits: waits(pull), by: pull.authorId === null || forWhat(pull.closing) === "done" ? null : (who([pull.authorId]).find(({ member }) => member !== null) ?? null), for: forWhat(pull.closing) })),
    // What's left comes first, and then what has a week, because someone thought about when.
    backlog: [...features.map((one) => ({ ...one, kind: null })), ...others].filter((one) => !one.done && (one.week === null || one.week > upTo || isLeft(one))).sort((a, b) => rank(a) - rank(b) || a.number - b.number).map((one) => ({ ...show(one), size: sizeOf(one), note: noteOn(one), ...kindOf(one) })),
    burndown: burndownOf(features.filter(({ week }) => week !== null && weeks.includes(week)).map((one) => ({ ...one, size: sizeOf(one) })), sprintDates(weeks, classes), now),
    unseen: weeks.some((week) => plans.get(week)?.unseen),
  };
}
/** Everything in it, of any kind. */
export const allOf = ({ weeks }: SprintWork) => weeks.flatMap(({ features, others }) => [...features, ...others]);
export const featuresOf = ({ weeks }: SprintWork) => weeks.flatMap(({ features }) => features);

const DAY = 24 * 60 * 60 * 1000;
/** From the class before a sprint, or a week before its own first one, to the class that ends it: without one in its last week, that's the next one, like in sprintsNow(). Null without a class of its own. */
export function sprintDates(weeks: readonly number[], classes: Classes): { from: Date; until: Date } | null {
  const own = classes.filter(({ week }) => weeks.includes(week));
  if (own.length === 0) return null;
  const before = classes.filter(({ week }) => week < own[0]!.week).at(-1)?.startsAt;
  return { from: before ?? new Date(own[0]!.startsAt.getTime() - 7 * DAY), until: (classes.find(({ week }) => week >= weeks.at(-1)!) ?? own.at(-1)!).startsAt };
}

/** How much is left in a sprint over time, in points by the size of each feature. It's about the team, names nobody, and counts toward nothing. */
export type Burndown = {
  from: Date;
  until: Date;
  /** Up to now, or to the last class. */
  to: Date;
  total: number;
  /** Each moment it changed, the start first. */
  steps: { at: Date; left: number }[];
  /** What was left at the end of each day so far. */
  days: { at: Date; left: number }[];
  left: number;
  /** How many features that is. */
  features: number;
  /** How many points the team is behind a steady pace. Less than 0 is ahead. Null once the sprint is over. */
  behind: number | null;
};
const NEW_YORK_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });

export function burndownOf(planned: readonly Pick<PlannedFeature, "opened" | "closed" | "size">[], dates: { from: Date; until: Date } | null, now: Date): Burndown | null {
  if (!dates || now <= dates.from) return null;
  const { from, until } = dates;
  const to = now < until ? now : until;
  // What was done before the sprint isn't work of the sprint, and what came after its end can't be either.
  const features = planned.filter(({ opened, closed }) => (closed === null || closed > from) && (opened === null || opened <= to));
  if (features.length === 0) return null;
  const openAt = (at: Date) => features.filter(({ opened, closed }) => (opened === null || opened <= at) && (closed === null || closed > at));
  const leftAt = (at: Date) => pointsIn(openAt(at));
  const moments = features.flatMap(({ opened, closed }) => [opened, closed]).filter((at) => at !== null && at > from && at <= to) as Date[];
  const steps = [from, ...moments.sort((a, b) => a.getTime() - b.getTime())].map((at) => ({ at, left: leftAt(at) })).filter(({ left }, index, all) => index === 0 || left !== all[index - 1]!.left);
  const days: Burndown["days"] = [];
  for (let at = from.getTime(); at < to.getTime() + DAY; at += DAY) {
    const day = NEW_YORK_DAY.format(at);
    if (day > NEW_YORK_DAY.format(to) || days.some((one) => NEW_YORK_DAY.format(one.at) === day)) continue;
    days.push({ at: new Date(at), left: steps.filter((step) => NEW_YORK_DAY.format(step.at) <= day).at(-1)!.left });
  }
  const left = leftAt(to);
  const total = pointsIn(features);
  const pace = total * ((until.getTime() - to.getTime()) / (until.getTime() - from.getTime()));
  return { from, until, to, total, steps, days, left, features: openAt(to).length, behind: now < until ? left - pace : null };
}

const count = (number: number, one: string) => `${number} ${one}${number === 1 ? "" : "s"}`;
/** The chart in one sentence, so it's never only a color or a line. */
export function burndownWords({ left, total, features, behind }: Burndown): string {
  if (features === 0) return "Every feature is done.";
  const points = `${left} of ${count(total, "point")}`;
  if (behind === null) return `${count(features, "feature")} ${features === 1 ? "wasn't" : "weren't"} done by the last class: ${points}.`;
  const off = Math.round(Math.abs(behind));
  return `${count(features, "feature")} left: ${points}. That's ${off === 0 ? "right on the line" : `about ${count(off, "point")} ${behind > 0 ? "behind" : "ahead of"} the line`}.`;
}

/** The open ones that are large, for the plan to ask about. */
export const largeIn = (work: SprintWork): SprintFeature[] => featuresOf(work).filter(({ size, done }) => size === "large" && !done);

const WEEKDAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long" });
/** One question for the next standup, about what the team has planned for itself, so without live coding. Never about the Backlog: `from` and `upTo` are the first and the last week that's planned now. Null once the classes are over. */
export function askAtStandup({ features, pulls }: RepoWork, classes: Classes, now: Date, { from, upTo } = { from: 0, upTo: Infinity }): string | null {
  const next = classes.find(({ startsAt }) => startsAt > now);
  if (!next) return null;
  const sorted = sortPlan(features.filter(({ week, live }) => !live && week !== null && week >= from && week <= upTo).map((feature) => ({ ...feature, open: !feature.done })), next.week);
  const pullRequests = pulls.filter(({ closed }) => closed === null).sort((a, b) => a.number - b.number);
  return standupWords({ ...sorted, pullRequests }, { isToday: NEW_YORK_DAY.format(next.startsAt) === NEW_YORK_DAY.format(now), weekday: WEEKDAY.format(next.startsAt) }).question;
}

export const NO_RETRO = "The last sprint has no retro here. It's in that week's homework.";
export const RETRO_EMPTY = "The retro is empty, and you can't write it once the sprint is finished.";
/** What to look at before a sprint is finished. None of it has to be done first. `unwritten` has the weeks where someone has no standup note. */
export function beforeClosing({ left, retro, unwritten, next }: { left: number; /** It's written, or this sprint has none. */ retro: boolean; unwritten: number[]; next: { sprint: number; goal: boolean; tpm: boolean } | null }): string[] {
  return [
    ...(left > 0 ? [`${left === 1 ? "1 issue isn't" : `${left} issues aren't`} done. ${left === 1 ? "It goes" : "They go"} back to the Backlog, and nothing changes on GitHub.`] : []),
    ...(retro ? [] : [RETRO_EMPTY]),
    ...unwritten.map((week) => `Someone has no standup note for Week ${week}, and nobody can write one once the sprint is finished.`),
    ...(next && !next.tpm ? [`Nobody is TPM of Sprint ${next.sprint} yet.`] : []),
    ...(next && !next.goal ? [`Sprint ${next.sprint} has no goal yet.`] : []),
  ];
}
