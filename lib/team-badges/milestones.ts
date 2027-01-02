// What a team planned for a week, and who does what of it, from its repo on GitHub (docs/github-app.md). A planned feature is an
// issue with the label "type: feature" and the week's milestone, the same as in the TPM brief. Moving one to a later week is good
// planning, so nothing here says that something moved. Server only.

import type { Db } from "../auth/store";
import { repoOf } from "../github/repo-name";
import { teamsWith } from "../github/repo-teams";
import { isLive } from "../team-plan/live";
import { sizeOf, type Size } from "../team-plan/sizes";

const FEATURE = "type: feature";
/** Work that isn't a feature. It's in a sprint all the same, and no badge looks at it. */
const OTHER_KINDS = ["bug", "chore", "docs"] as const;
/** Null for a feature, also when it has another kind too. */
export const kindOf = (labels: readonly string[]) => (labels.includes(FEATURE) ? null : OTHER_KINDS.find((kind) => labels.includes(`type: ${kind}`)) ?? null);
export type OtherWork = PlannedFeature & { assigneeIds: string[]; /** Null for one that only has a week. */ kind: (typeof OTHER_KINDS)[number] | null };

export type RepoTeam = { id: string; repoUrl: string | null; repoLabels: readonly string[] };
export type Feature = { number: number; title: string; url: string; assigneeIds: string[]; done: boolean };
export type Plan = { url: string; features: Feature[]; /** The milestone has issues from before the app that the platform can't see yet. */ unseen: boolean; /** Something that wasn't done in time was moved on with Publish on the team's board. */ left?: boolean };
/** `opened` is null for one from before the platform kept it. `live` is for the instructor to code in class, so no plan, badge or point has it. */
export type PlannedFeature = Omit<Feature, "assigneeIds"> & { week: number | null; /** Null without a size label. */ size: Size | null; opened: Date | null; closed: Date | null; live?: boolean };
export type TeamPull = { number: number; title: string; url: string; draft: boolean; reviewed: boolean; approved: boolean; closed: Date | null; merged: boolean; /** The issues it says it closes. */ closing: number[]; /** GitHub's number for who opened it. Null for one from before we looked. */ authorId: string | null };
export type RepoWork = { url: string; /** GitHub's number for the repo. */ repoId: string; /** Also when no event has said it yet. */ isPrivate: boolean; plans: Map<number, Plan>; /** Everything planned, also without a week. */ features: PlannedFeature[]; /** The team's issues of another kind, and the ones without a kind that have a week or the team's label. */ others: OtherWork[]; /** The team's pull requests: with one of its labels in a repo that teams share, or else all of them. */ pulls: TeamPull[]; issues: { number: number; title: string; labels: string[]; assigneeIds: string[]; /** Null for one from before we looked. */ authorId: string | null; week: number | null; closedAt: Date | null }[]; reviews: { reviewerId: string; pull: number; submittedAt: Date }[] };

/** What the platform knows of the repo of each team. A team isn't in it when its repo doesn't have the app, or when a team with that repo has an EPL partner: an event that came just as it got one can have left something. `since` leaves out an earlier semester. */
export async function loadRepoWork(db: Db, teams: readonly RepoTeam[], since: Date): Promise<Map<string, RepoWork>> {
  const withRepo = teams.flatMap((team) => (team.repoUrl ? [{ ...team, name: repoOf(team.repoUrl) }] : []));
  if (withRepo.length === 0) return new Map();
  const partners = new Set((await teamsWith(db, withRepo.map(({ name }) => name))).flatMap(({ repo, partner }) => (partner ? [repo] : [])));
  const linked = withRepo.filter(({ name }) => !partners.has(name));
  if (linked.length === 0) return new Map();
  const repos = await db.gitHubRepo.findMany({ where: { fullName: { in: linked.map(({ name }) => name) } }, include: { milestones: true, issues: { orderBy: { number: "asc" } }, reviews: { where: { submittedAt: { gte: since } } } } });
  return new Map(
    linked.flatMap(({ id, name, repoLabels }) => {
      const repo = repos.find(({ fullName }) => fullName === name);
      if (!repo) return [];
      const weekOf = new Map(repo.milestones.map(({ number, week }) => [number, week]));
      const issues = repo.issues.filter(({ pull, notPlanned, closedAt }) => !pull && !notPlanned && (closedAt === null || closedAt >= since)).map((issue) => ({ ...issue, week: issue.milestone === null ? null : (weekOf.get(issue.milestone) ?? null) }));
      const isOwn = (labels: string[]) => repoLabels.length === 0 || labels.some((label) => repoLabels.includes(label));
      const planned = issues.filter(({ labels }) => labels.includes(FEATURE) && isOwn(labels));
      const url = `https://github.com/${name}`;
      const show = ({ number, title, week, labels, openedAt, closedAt }: (typeof issues)[number]) => ({ number, title, url: `${url}/issues/${number}`, done: closedAt !== null, week, size: sizeOf(labels), opened: openedAt, closed: closedAt, ...(isLive(labels) && { live: true }) });
      const features = planned.map(show);
      // An issue template can put a kind on for anyone, so the Backlog says when someone else opened it (writers.ts).
      const others = issues.filter(({ labels, week }) => !labels.includes(FEATURE) && isOwn(labels) && (repoLabels.length > 0 || week !== null || kindOf(labels) !== null)).map((issue) => ({ ...show(issue), assigneeIds: issue.assigneeIds, kind: kindOf(issue.labels) }));
      const pulls = repo.issues.filter(({ pull, labels, closedAt }) => pull && isOwn(labels) && (closedAt === null || closedAt >= since)).map(({ number, title, draft, closedAt, mergeSha, closing, authorId }) => {
        const reviews = repo.reviews.filter((review) => review.pull === number);
        return { number, title, url: `${url}/pull/${number}`, draft, reviewed: reviews.length > 0, approved: reviews.some(({ approved }) => approved), closed: closedAt, merged: mergeSha !== null, closing, authorId };
      });
      const plans = new Map<number, Plan>();
      for (const { number, week, issues: count } of [...repo.milestones].sort((a, b) => a.number - b.number)) {
        if (week === null) continue;
        const its = planned.filter(({ milestone, labels }) => milestone === number && !isLive(labels)).map(({ number: issue, title, assigneeIds, closedAt }) => ({ number: issue, title, url: `https://github.com/${name}/issues/${issue}`, assigneeIds, done: closedAt !== null }));
        const unseen = repo.issues.filter(({ milestone }) => milestone === number).length < count;
        // Two milestones for one week are one plan.
        const before = plans.get(week);
        const left = repo.issues.some(({ leftWeeks, labels, closedAt }) => leftWeeks.includes(week) && (closedAt === null || closedAt >= since) && labels.includes(FEATURE) && isOwn(labels));
        plans.set(week, before ? { ...before, features: [...before.features, ...its], unseen: before.unseen || unseen } : { url: `${url}/milestone/${number}`, features: its, unseen, left });
      }
      return [[id, { url, repoId: repo.id, isPrivate: repo.private !== false, plans, features, others, pulls, issues, reviews: repo.reviews }] as const];
    }),
  );
}

/** Everything that was planned is done. Never for a week with nothing planned, one with something left over, or while something can be missing here. */
export const isFinished = (plan: Plan | undefined): boolean => plan !== undefined && !plan.unseen && !plan.left && plan.features.length > 0 && plan.features.every(({ done }) => done);

type Classes = readonly { week: number; startsAt: Date }[];
const WEEK = 7 * 24 * 60 * 60 * 1000;

/** What's from before the semester doesn't count, or from a week before its first class when that's earlier. Without a date yet, everything does. */
export function countsFrom(semester: { startsOn: Date | null } | undefined, classes: Classes): Date {
  if (!semester?.startsOn) return new Date(0);
  return new Date(Math.min(semester.startsOn.getTime(), ...classes.map(({ startsAt }) => startsAt.getTime() - WEEK)));
}

const startOf = (classes: Classes, week: number) => classes.find((one) => one.week === week)?.startsAt;

/** The week whose milestone is due next: by the start of that week's class. Null after the last class. */
export const milestoneWeek = (classes: Classes, now: Date): number | null => classes.find(({ startsAt }) => startsAt > now)?.week ?? null;

/** The weeks a team finished. One that's still ahead waits for its turn, because more can be planned for it. */
export function finishedWeeks({ plans }: RepoWork, classes: Classes, now: Date): number[] {
  const current = milestoneWeek(classes, now);
  return [...plans].flatMap(([week, plan]) => (isFinished(plan) && classes.some((one) => one.week === week) && (current === null || week <= current) ? [week] : []));
}

export type PersonsWork = { /** Closed for this week, and what they're on. */ closed: string[]; open: string[]; closedInSprint: number; reviewedInSprint: number };
/** What someone does for a week: the issues they're assigned to, and the pull requests they reviewed. */
export function workOf({ issues, reviews }: RepoWork, gitHubIds: readonly string[], { classes, week, sprintFrom, until }: { classes: Classes; week: number; /** The first week of the sprint. */ sprintFrom: number; /** For a week that's over: what came later isn't counted. */ until?: Date }): PersonsWork {
  // Nobody on the team does what's for live coding, whoever GitHub shows on it.
  const theirs = issues.filter(({ assigneeIds, labels }) => !isLive(labels) && assigneeIds.some((id) => gitHubIds.includes(id)));
  // A milestone's week begins with the class before it.
  const [weekStart, sprintStart] = [week, sprintFrom].map((from) => startOf(classes, from - 1) ?? new Date(0)) as [Date, Date];
  const inTime = (at: Date, from: Date) => at >= from && (until === undefined || at <= until);
  const closedSince = (from: Date) => theirs.filter(({ closedAt }) => closedAt !== null && inTime(closedAt, from));
  return {
    closed: theirs.filter(({ closedAt, week: due }) => closedAt !== null && (inTime(closedAt, weekStart) || due === week)).map(({ title }) => title),
    open: theirs.filter(({ closedAt, week: due }) => closedAt === null && (due === null || due <= week)).map(({ title }) => title),
    closedInSprint: closedSince(sprintStart).length,
    reviewedInSprint: new Set(reviews.filter(({ reviewerId, submittedAt }) => gitHubIds.includes(reviewerId) && inTime(submittedAt, sprintStart)).map(({ pull }) => pull)).size,
  };
}
