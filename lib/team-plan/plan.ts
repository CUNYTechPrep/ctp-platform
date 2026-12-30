// A team's plan from what GitHub's events told us about its repo (docs/github-app.md): what's done, late and next, by milestone, and what
// happened in one week. It names features and pull requests and never a person. Pure.

import type { PlannedFeature, RepoWork } from "../team-badges/milestones";
import { sortPlan, standupWords, waitingOn } from "./rules";

type Classes = readonly { week: number; startsAt: Date }[];
export type PlanFeature = { number: number; title: string; url: string; done: boolean };
export type PlanMilestone = { week: number; due: Date; /** On GitHub. Null while nobody made it there. */ url: string | null; features: PlanFeature[]; /** GitHub has issues in it that the platform can't see yet. */ unseen: boolean; is: "over" | "now" | "ahead" };
/** `left` is null for a week that's ahead. */
export type Left = { week: number; left: number | null };
export type Plan = {
  /** The repo on GitHub. */
  url: string;
  /** The week of the next class. Null after the last one. */
  week: number | null;
  total: number;
  done: number;
  late: (PlanFeature & { week: number })[];
  left: number;
  classesLeft: number;
  /** The weeks that something is planned for, and the one that's on now. */
  milestones: PlanMilestone[];
  noWeek: PlanFeature[];
  pulls: { number: number; title: string; url: string; waits: string }[];
  /** How many features were left at the start of each class so far, and for the next one how many are left now. Empty without a feature. */
  burndown: Left[];
  /** Null once the classes are over. */
  words: { summary: string; question: string } | null;
};
export type WeekWork = { week: number; due: Date; planned: PlanFeature[]; /** Finished in that week, whatever week they were due. */ finished: PlanFeature[]; merged: { number: number; title: string; url: string }[] };

const show = ({ number, title, url, done }: PlannedFeature | PlanFeature): PlanFeature => ({ number, title, url, done });
const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" });
const WEEKDAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long" });

export function planOf({ url, plans, features, pulls }: RepoWork, classes: Classes, now: Date): Plan {
  const next = classes.find(({ startsAt }) => startsAt > now) ?? null;
  const last = classes.at(-1)?.week ?? 0;
  const sorted = sortPlan(features.map((feature) => ({ ...feature, open: !feature.done })), next?.week ?? last + 1);
  const open = pulls.filter(({ closed }) => closed === null).sort((a, b) => a.number - b.number);
  const leftAt = (at: Date) => features.filter(({ opened, closed }) => (opened === null || opened <= at) && (closed === null || closed > at)).length;
  return {
    url,
    week: next?.week ?? null,
    total: sorted.total,
    done: sorted.done.length,
    late: sorted.late.map((feature) => ({ ...show(feature), week: feature.week! })),
    left: sorted.left,
    classesLeft: classes.filter(({ startsAt }) => startsAt > now).length,
    milestones: classes.flatMap(({ week, startsAt }): PlanMilestone[] => {
      const plan = plans.get(week);
      const is = startsAt <= now ? "over" : week === next?.week ? "now" : "ahead";
      return plan || is === "now" ? [{ week, due: startsAt, url: plan?.url ?? null, features: (plan?.features ?? []).map(show as (feature: PlanFeature) => PlanFeature), unseen: plan?.unseen ?? false, is }] : [];
    }),
    noWeek: sorted.noWeek.map(show),
    pulls: open.map((pull) => ({ number: pull.number, title: pull.title, url: pull.url, waits: waitingOn(pull).join(", ") || "reviewed, and not approved yet" })),
    burndown: features.length === 0 ? [] : classes.flatMap(({ week, startsAt }) => (startsAt <= now ? [{ week, left: leftAt(startsAt) }] : [{ week, left: week === next?.week ? leftAt(now) : null }])),
    words: next && standupWords({ ...sorted, pullRequests: open }, { isToday: DAY.format(next.startsAt) === DAY.format(now), weekday: WEEKDAY.format(next.startsAt) }),
  };
}

/** What happened in a week, which goes from the class before it to its own. */
export function weekWork({ plans, features, pulls }: RepoWork, classes: Classes, week: number): WeekWork | null {
  const due = classes.find((one) => one.week === week)?.startsAt;
  if (!due) return null;
  const from = classes.filter((one) => one.week < week).at(-1)?.startsAt ?? new Date(0);
  const during = (at: Date | null) => at !== null && at > from && at <= due;
  return { week, due, planned: (plans.get(week)?.features ?? []).map((feature) => show(feature)), finished: features.filter(({ closed }) => during(closed)).map(show), merged: pulls.filter(({ merged, closed }) => merged && during(closed)).map(({ number, title, url }) => ({ number, title, url })) };
}

const HOUR = 60 * 60 * 1000;
/** The week to open on: the one that's on, and the rest of the day after a class still its own, because that's when its standup is written down. */
export function weekToOpen(classes: Classes, now: Date): number | null {
  const justHad = classes.filter(({ startsAt }) => startsAt <= now && now.getTime() - startsAt.getTime() < 24 * HOUR).at(-1);
  return (justHad ?? classes.find(({ startsAt }) => startsAt > now) ?? classes.at(-1))?.week ?? null;
}
