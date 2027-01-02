// What a good week takes for each role, counted from the team's repo on GitHub. With one good week in the sprint, whoever decides
// about badges can give them the one for the role. A bad week never undoes a good one. Pure. docs/github-app.md has the rules in words.

import type { RoleBadgeKind } from "../badges/badges";
import { formatClassTime } from "../homework/weeks";
import { isFinished, milestoneWeek, type RepoWork } from "./milestones";

export type Build = { workflow: string; sha: string; passed: boolean; scan: boolean; endedAt: Date };
export type Alert = { kind: string; openedAt: Date; closedAt: Date | null };
/** The label that the "Protected code" check puts on a pull request that changes a file with an owner in CODEOWNERS (docs/github-app.md). */
export const SHARED_CODE = "shared code";
/** One that touches shared code, or takes another one back. */
export type Pull = { number: number; sharedCode: boolean; /** It has one of the team's labels. */ own: boolean; authorId: string | null; mergedAt: Date | null; isOpen: boolean; reverts: number | null };
export type Review = { pull: number; reviewerId: string; approved: boolean; submittedAt: Date };
export type RoleRepo = Pick<RepoWork, "plans"> & { pulls: Pull[]; reviews: Review[]; /** On GitHub. */ url: string; builds: Build[]; alerts: Alert[]; /** Teams share this repo, so not everything in it is theirs. */ shared: boolean; /** Commits on main from a pull request with one of the team's labels. */ ownCommits: ReadonlySet<string> };
export type SprintDates = { weeks: number[]; /** The last class of the sprint before. */ from: Date; /** Its own last class, or the next one when its last week has none. */ until: Date; classes: readonly { week: number; startsAt: Date }[] };

/** "open" can still be made good, and "missed" can't. */
export type RoleCheck = { goal: string; now: string; is: "done" | "so far" | "open" | "missed" };
/** One good week is what each role takes. "holds": they have one, and it can only be lost by something they approved being reverted. "can": there's still a chance. */
export type GoodWeek = "good" | "holds" | "can" | "none";
export type RoleProgress = { checks: RoleCheck[]; good: GoodWeek; link: { text: string; href: string } };
export const GOOD_WEEK: Record<GoodWeek, string> = {
  good: "You have your good week.",
  holds: "You have your good week, as long as nothing you approved in it gets reverted before the sprint ends.",
  can: "You can still earn it. One good week is enough.",
  none: "There was no good week in this sprint.",
};

/** What each role is for, and what a good week is. */
export const ROLE_GOALS: Record<RoleBadgeKind, { about: string; goals: string[] }> = {
  TPM: { about: "For running the team's week: planning it, keeping it the right size and getting it done.", goals: ["Your team finishes that week's milestone"] },
  DEVOPS: { about: "For keeping main green, so the whole team can ship.", goals: ["Main is green when class starts"] },
  SECURITY: { about: "For keeping the team's code safe: the checks are on, and what they find gets fixed.", goals: ["Code scanning runs on main in the sprint", "The week ends with no open alerts"] },
  PLATFORM: { about: "For looking after the code that every team shares.", goals: ["You review each of your team's pull requests that touch shared code, before it merges", "Nothing you approved that week gets reverted before the sprint ends"] },
};
/** Why a role can't be counted for this repo. Null when it can. */
export const notCounted = (role: RoleBadgeKind, shared: boolean): string | null =>
  role === "SECURITY" && shared
    ? "The platform can't count this one yet for teams that share a repo. It has to know which folders are whose first."
    : role === "PLATFORM" && !shared
      ? "This one is for teams that share a repo. Yours has one of its own, so no other team uses the code in it."
      : null;

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long" });
const some = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
const has = (count: number) => (count === 1 ? "has" : "have");
type Class = SprintDates["classes"][number];

/** The classes of the sprint, each with when its week began: at the class before it. A week without a class isn't there. */
function weeksOf({ weeks, from, classes }: SprintDates): (Class & { began: Date })[] {
  const inOrder = [...classes].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  return inOrder.flatMap((one, at) => (weeks.includes(one.week) ? [{ ...one, began: inOrder[at - 1]?.startsAt ?? from }] : []));
}
const standing = (checks: readonly RoleCheck[], over: boolean): GoodWeek => (checks.some(({ is }) => is === "done") ? "good" : over ? "none" : "can");

function forTpm({ plans, url }: RoleRepo, dates: SprintDates, now: Date): RoleProgress {
  const next = milestoneWeek(dates.classes, now);
  const checks = weeksOf(dates).map(({ week, startsAt: due }): RoleCheck => {
    const plan = plans.get(week);
    const goal = `Your team finishes its Week ${week} milestone`;
    const by = due <= now ? `It was due by class on ${formatClassTime(due)}` : `It's due by class on ${formatClassTime(due)}`;
    if (!plan || plan.features.length === 0) return { goal, now: `Nothing is planned for it yet. ${by}.`, is: "open" };
    const done = plan.features.filter((feature) => feature.done).length;
    const said = `${done} of ${some(plan.features.length, "feature")} done`;
    // More can still be planned for a week that's ahead.
    if (isFinished(plan) && (next === null || week <= next)) return { goal, now: `${said}.`, is: "done" };
    return { goal, now: plan.unseen ? `${said}. It has issues that the platform can't see yet.` : `${said}. ${by}.`, is: due <= now || plan.unseen ? "open" : "so far" };
  });
  return { checks, good: standing(checks, now >= dates.until), link: { text: "Open your team's repo on GitHub", href: url } };
}

/** Main at a moment. Every workflow counts by its newest run that ended, so one that still runs changes nothing yet. In a shared repo, a red one counts only when it came from the team's own pull request. */
export function mainAt({ builds, shared, ownCommits }: Pick<RoleRepo, "builds" | "shared" | "ownCommits">, at: Date): "green" | "red" | "unknown" {
  const counted = builds.filter(({ passed, sha, endedAt }) => (passed || !shared || ownCommits.has(sha)) && endedAt <= at).sort((a, b) => a.endedAt.getTime() - b.endedAt.getTime());
  const newest = new Map(counted.map(({ workflow, passed }) => [workflow, passed]));
  return newest.size === 0 ? "unknown" : [...newest.values()].includes(false) ? "red" : "green";
}

/** The classes that count for DevOps: those of the sprint that start after the team picked them. With only one left, the next sprint's first class counts too, so everyone has two chances. */
export function devOpsClasses(dates: SprintDates, pickedAt: Date | null): Class[] {
  const own = weeksOf(dates).filter(({ startsAt }) => pickedAt === null || startsAt > pickedAt).map(({ week, startsAt }) => ({ week, startsAt }));
  const after = own.at(-1)?.startsAt ?? pickedAt ?? dates.from;
  // By its week, because without a class in the sprint's last week it's also the one that ends this sprint.
  const next = [...dates.classes].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime()).find(({ week, startsAt }) => week > dates.weeks.at(-1)! && startsAt > after);
  return own.length < 2 && next ? [...own, next] : own;
}

const NOT_GREEN = { red: "Main is red now.", unknown: "There's no build of main yet that the platform knows of." };
function forDevOps(repo: RoleRepo, dates: SprintDates, now: Date, pickedAt: Date | null): RoleProgress {
  const classes = devOpsClasses(dates, pickedAt);
  const next = classes.find(({ startsAt }) => startsAt > now);
  const checks = classes.map(({ week, startsAt }): RoleCheck => {
    const goal = `Main is green when your Week ${week} class starts`;
    if (startsAt <= now) {
      const was = mainAt(repo, startsAt);
      return { goal, now: was === "green" ? "It was green." : was === "red" ? "It was red." : "There was no build of main yet that the platform knows of.", is: was === "green" ? "done" : "missed" };
    }
    const when = `Class starts on ${formatClassTime(startsAt)}.`;
    if (startsAt !== next?.startsAt) return { goal, now: when, is: "so far" };
    const main = mainAt(repo, now);
    return main === "green" ? { goal, now: `Main is green now. ${when}`, is: "so far" } : { goal, now: `${NOT_GREEN[main]} Get it green before class on ${DAY.format(startsAt)}.`, is: "open" };
  });
  return { checks, good: standing(checks, next === undefined), link: { text: "See the builds on GitHub", href: `${repo.url}/actions` } };
}

function forSecurity(repo: RoleRepo, dates: SprintDates, now: Date): RoleProgress {
  const { from, until } = dates;
  const scans = repo.builds.some(({ scan, endedAt }) => scan && endedAt > from && endedAt <= until && endedAt <= now);
  const openAt = (at: Date) => repo.alerts.filter(({ openedAt, closedAt }) => openedAt <= at && (closedAt === null || closedAt > at)).length;
  const weeks = weeksOf(dates).map(({ week, startsAt: end, began }): RoleCheck => {
    const goal = `Week ${week} ends with no open alerts`;
    const open = openAt(end <= now ? end : now);
    if (end <= now) return { goal, now: open > 0 ? `It ended with ${some(open, "open alert")}.` : "It ended with none.", is: open > 0 ? "missed" : "done" };
    if (began > now) return { goal, now: `It ends on ${formatClassTime(end)}.`, is: "so far" };
    return { goal, now: open > 0 ? `${some(open, "alert")} ${has(open)} to be fixed by ${formatClassTime(end)}.` : "None are open now.", is: open > 0 ? "open" : "so far" };
  });
  const over = now >= until;
  return {
    checks: [{ goal: "Code scanning runs on main in the sprint", now: scans ? "It ran in this sprint." : over ? "It didn't run in this sprint." : "It hasn't run in this sprint yet. Turn it on in the repo's settings on GitHub.", is: scans ? "done" : over ? "missed" : "open" }, ...weeks],
    // Without a scan, no alert says nothing.
    good: scans ? standing(weeks, over) : over ? "none" : "can",
    link: { text: "See the alerts on GitHub", href: `${repo.url}/security` },
  };
}

/** Any review of someone else's pull request counts, and only an approval can be reverted. In a week where none of the team's merged, one review of another team's does. */
function forPlatform({ pulls, reviews, url }: RoleRepo, holder: readonly string[], dates: SprintDates, now: Date): RoleProgress {
  const over = now >= dates.until;
  const shared = pulls.filter(({ sharedCode, authorId }) => sharedCode && !(authorId !== null && holder.includes(authorId)));
  const mine = reviews.filter(({ reviewerId, submittedAt }) => holder.includes(reviewerId) && submittedAt <= dates.until && submittedAt <= now);
  const sawInTime = ({ number, mergedAt }: Pull) => mine.some(({ pull, submittedAt }) => pull === number && (mergedAt === null || submittedAt <= mergedAt));
  const own = shared.filter((pull) => pull.own);
  const waiting = own.filter((pull) => pull.isOpen && !sawInTime(pull)).length;
  const checks = weeksOf(dates).map(({ week, startsAt: end, began }): RoleCheck => {
    const goal = `In Week ${week}, you review your team's shared code before it merges, and it stays merged`;
    if (began > now) return { goal, now: `The week starts after class on ${formatClassTime(began)}.`, is: "so far" };
    const inWeek = (at: Date | null) => at !== null && at > began && at <= end && at <= now;
    const merged = own.filter(({ mergedAt }) => inWeek(mergedAt));
    const without = merged.filter((pull) => !sawInTime(pull)).length;
    const seen = new Set(mine.filter(({ pull, submittedAt }) => inWeek(submittedAt) && shared.some(({ number }) => number === pull)).map(({ pull }) => pull));
    for (const pull of merged) if (sawInTime(pull)) seen.add(pull.number);
    const approved = new Set(mine.filter(({ approved: yes, submittedAt }) => yes && inWeek(submittedAt)).map(({ pull }) => pull));
    const reverted = pulls.filter(({ reverts, mergedAt }) => reverts !== null && approved.has(reverts) && mergedAt !== null && mergedAt <= dates.until && mergedAt <= now).length;
    const weekOver = end <= now;
    if (without > 0) return { goal, now: `${some(without, "pull request")} merged without your review.`, is: "missed" };
    if (reverted > 0) return { goal, now: `${reverted} that you approved ${reverted === 1 ? "was" : "were"} reverted.`, is: "missed" };
    if (seen.size === 0) return weekOver ? { goal, now: "You didn't review one.", is: "missed" } : { goal, now: `You haven't reviewed one this week yet. ${waiting > 0 ? `${waiting} ${waiting === 1 ? "is" : "are"} waiting for you.` : "One of another team's counts too."}`, is: "open" };
    const said = `You reviewed ${seen.size}.`;
    if (over) return { goal, now: said, is: "done" };
    if (weekOver) return { goal, now: `${said} It counts unless something you approved gets reverted before the sprint ends.`, is: "so far" };
    return waiting > 0 ? { goal, now: `${said} ${waiting} ${waiting === 1 ? "is" : "are"} waiting for you.`, is: "open" } : { goal, now: said, is: "so far" };
  });
  const holds = !over && weeksOf(dates).some(({ startsAt }, at) => startsAt <= now && checks[at]!.is === "so far");
  return { checks, good: holds ? "holds" : standing(checks, over), link: { text: "See the pull requests on GitHub", href: `${url}/pulls?q=${encodeURIComponent(`is:pr label:"${SHARED_CODE}"`)}` } };
}

/** Who has the role: GitHub's numbers for their accounts, and when the team picked them. */
export type RoleHolding = { gitHubIds?: readonly string[]; pickedAt?: Date | null };
/** Null when the platform can't count this role for this repo. */
export function roleProgress(role: RoleBadgeKind, repo: RoleRepo, dates: SprintDates, now: Date, { gitHubIds = [], pickedAt = null }: RoleHolding = {}): RoleProgress | null {
  if (notCounted(role, repo.shared) !== null) return null;
  return role === "TPM" ? forTpm(repo, dates, now) : role === "DEVOPS" ? forDevOps(repo, dates, now, pickedAt) : role === "PLATFORM" ? forPlatform(repo, gitHubIds, dates, now) : forSecurity(repo, dates, now);
}

/** The same words about somebody else, for whoever decides about their badge. */
export const aboutThem = (text: string): string =>
  text
    .replace(/\bYour team picked you\b/g, "Their team picked them")
    .replace(/\b(before|for|by|without) you\b/g, "$1 them")
    .replace(/\bYou haven't\b/g, "They haven't")
    .replace(/\bYou\b/g, "They")
    .replace(/\byou\b/g, "they")
    .replace(/\bYours\b/g, "Theirs")
    .replace(/\bYour\b/g, "Their")
    .replace(/\byour\b/g, "their");

/** Once the sprint is over: "waiting" is for DevOps, when the next sprint's first class still counts. */
export const roleOutcome = ({ good }: RoleProgress): "met" | "waiting" | "not met" => (good === "good" ? "met" : good === "none" ? "not met" : "waiting");
