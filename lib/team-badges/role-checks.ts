// What someone with a role holds until the sprint ends, counted from the team's repo on GitHub. When all of it held, whoever decides
// about badges can give them the one for the role. Pure. docs/github-app.md has the rules in words.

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
export type SprintDates = { weeks: number[]; /** The last class of the sprint before. */ from: Date; /** Its own last class. */ until: Date; classes: readonly { week: number; startsAt: Date }[] };

/** "open" can still be made good, and "missed" can't. */
export type RoleCheck = { goal: string; now: string; is: "done" | "so far" | "open" | "missed" };
export type MainDay = { /** Like 2027-03-01. */ day: string; is: "green" | "fixed" | "red" | "red now" | "unknown" | "ahead" };
export type RoleProgress = { checks: RoleCheck[]; days?: MainDay[]; link: { text: string; href: string } };

/** What each role is for, and what it takes. */
export const ROLE_GOALS: Record<RoleBadgeKind, { about: string; goals: string[] }> = {
  TPM: { about: "For running the team's week: planning it, keeping it the right size and getting it done.", goals: ["Your team finishes its milestone every week of the sprint"] },
  DEVOPS: { about: "For keeping main green, so the whole team can ship.", goals: ["Main is green at the end of every weekday", "A red build gets fixed the same day"] },
  SECURITY: { about: "For keeping the team's code safe: the checks are on, and what they find gets fixed.", goals: ["Code scanning runs on main", "Each week ends with no open alerts"] },
  PLATFORM: { about: "For looking after the code that every team shares.", goals: ["You review your team's pull requests that touch shared code, before they merge", "Nothing you approved gets reverted"] },
};
/** Why a role can't be counted for this repo. Null when it can. */
export const notCounted = (role: RoleBadgeKind, shared: boolean): string | null =>
  role === "SECURITY" && shared
    ? "The platform can't count this one yet for teams that share a repo. It has to know which folders are whose first."
    : role === "PLATFORM" && !shared
      ? "This one is for teams that share a repo. Yours has one of its own, so no other team uses the code in it."
      : null;

const NEW_YORK = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const dayOf = (at: Date) => NEW_YORK.format(at);
const some = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
const has = (count: number) => (count === 1 ? "has" : "have");

/** The weekdays after the day of `from`, up to and with the day of `until`. */
export function weekdays(from: Date, until: Date): string[] {
  const days: string[] = [];
  const last = dayOf(until);
  for (let at = Date.parse(`${dayOf(from)}T12:00:00Z`) + 86_400_000; ; at += 86_400_000) {
    const day = new Date(at).toISOString().slice(0, 10);
    if (day > last) return days;
    if (![0, 6].includes(new Date(at).getUTCDay())) days.push(day);
  }
}

/** Main on each weekday. Every workflow counts by its newest run. In a shared repo, a red one counts only when it came from the team's own pull request. */
export function mainDays({ builds, shared, ownCommits }: Pick<RoleRepo, "builds" | "shared" | "ownCommits">, { from, until }: Pick<SprintDates, "from" | "until">, now: Date): MainDay[] {
  const counted = builds.filter(({ passed, sha, endedAt }) => (passed || !shared || ownCommits.has(sha)) && endedAt <= until && endedAt <= now).sort((a, b) => a.endedAt.getTime() - b.endedAt.getTime());
  const today = dayOf(now);
  return weekdays(from, until).map((day) => {
    if (day > today) return { day, is: "ahead" };
    const newest = new Map(counted.filter(({ endedAt }) => dayOf(endedAt) <= day).map((build) => [build.workflow, build.passed]));
    if (newest.size === 0) return { day, is: "unknown" };
    if ([...newest.values()].includes(false)) return { day, is: day === today && now < until ? "red now" : "red" };
    return { day, is: counted.some(({ passed, endedAt }) => !passed && dayOf(endedAt) === day) ? "fixed" : "green" };
  });
}

function forTpm({ plans, url }: RoleRepo, { weeks, classes }: SprintDates, now: Date): RoleProgress {
  const next = milestoneWeek(classes, now);
  const checks = weeks.flatMap((week): RoleCheck[] => {
    const due = classes.find((one) => one.week === week)?.startsAt;
    if (!due) return [];
    const plan = plans.get(week);
    const goal = `Your team finishes its Week ${week} milestone`;
    const by = due <= now ? `It was due by class on ${formatClassTime(due)}` : `It's due by class on ${formatClassTime(due)}`;
    if (!plan || plan.features.length === 0) return [{ goal, now: `Nothing is planned for it yet. ${by}.`, is: "open" }];
    const done = plan.features.filter((feature) => feature.done).length;
    const said = `${done} of ${some(plan.features.length, "feature")} done`;
    // More can still be planned for a week that's ahead.
    if (isFinished(plan) && (next === null || week <= next)) return [{ goal, now: `${said}.`, is: "done" }];
    return [{ goal, now: plan.unseen ? `${said}. It has issues that the platform can't see yet.` : `${said}. ${by}.`, is: due <= now || plan.unseen ? "open" : "so far" }];
  });
  return { checks, link: { text: "Open your team's repo on GitHub", href: url } };
}

function forDevOps(repo: RoleRepo, dates: SprintDates, now: Date): RoleProgress {
  const days = mainDays(repo, dates, now);
  const count = (...is: MainDay["is"][]) => days.filter((day) => is.includes(day.is)).length;
  const [good, red, fixed, ahead, unknown] = [count("green", "fixed"), count("red"), count("fixed"), count("ahead", "red now"), count("unknown")];
  const known = good + red + count("red now") > 0;
  const is = red > 0 ? "missed" : !known || count("red now") > 0 ? "open" : ahead > 0 || now < dates.until ? "so far" : "done";
  return {
    checks: [
      { goal: ROLE_GOALS.DEVOPS.goals[0]!, now: known ? `${good} of ${days.length - ahead - unknown} days${ahead > 0 ? ` so far, ${ahead} to go` : ""}.` : "There's no build of main yet that the platform knows of.", is },
      { goal: ROLE_GOALS.DEVOPS.goals[1]!, now: red > 0 ? `Main was still red at the end of ${some(red, "day")}.` : count("red now") > 0 ? "Main is red now. Fix it today, and it counts as fixed." : fixed > 0 ? `Main went red on ${some(fixed, "day")}, and it was fixed the same day.` : "None went red.", is },
    ],
    days,
    link: { text: "See the builds on GitHub", href: `${repo.url}/actions` },
  };
}

function forSecurity(repo: RoleRepo, { weeks, from, until, classes }: SprintDates, now: Date): RoleProgress {
  const scans = repo.builds.some(({ scan, endedAt }) => scan && endedAt > from && endedAt <= until);
  const openAt = (at: Date) => repo.alerts.filter(({ openedAt, closedAt }) => openedAt <= at && (closedAt === null || closedAt > at)).length;
  return {
    checks: [
      { goal: ROLE_GOALS.SECURITY.goals[0]!, now: scans ? "It ran in this sprint." : "It hasn't run in this sprint yet. Turn it on in the repo's settings on GitHub.", is: scans ? "done" : now >= until ? "missed" : "open" },
      ...weeks.flatMap((week): RoleCheck[] => {
        const end = classes.find((one) => one.week === week)?.startsAt;
        const start = classes.find((one) => one.week === week - 1)?.startsAt;
        if (!end) return [];
        const goal = `Week ${week} ends with no open alerts`;
        const open = openAt(end <= now ? end : now);
        if (end <= now) return [{ goal, now: open > 0 ? `It ended with ${some(open, "open alert")}.` : "It ended with none.", is: open > 0 ? "missed" : "done" }];
        if (start && start > now) return [{ goal, now: `It ends on ${formatClassTime(end)}.`, is: "so far" }];
        return [{ goal, now: open > 0 ? `${some(open, "alert")} ${has(open)} to be fixed by ${formatClassTime(end)}.` : "None are open now.", is: open > 0 ? "open" : "so far" }];
      }),
    ],
    link: { text: "See the alerts on GitHub", href: `${repo.url}/security` },
  };
}

/** Any review of someone else's pull request counts, and only an approval can be reverted. In a sprint where the team has none, one of another team's does. */
function forPlatform({ pulls, reviews, url }: RoleRepo, holder: readonly string[], { from, until }: SprintDates, now: Date): RoleProgress {
  const over = now >= until;
  const inSprint = (at: Date | null): at is Date => at !== null && at > from && at <= until && at <= now;
  const shared = pulls.filter(({ sharedCode, authorId }) => sharedCode && !(authorId !== null && holder.includes(authorId)));
  const mine = reviews.filter(({ reviewerId, submittedAt }) => holder.includes(reviewerId) && submittedAt <= until && submittedAt <= now);
  const sawInTime = ({ number, mergedAt }: Pull) => mine.some(({ pull, submittedAt }) => pull === number && (mergedAt === null || submittedAt <= mergedAt));
  const own = shared.filter((pull) => pull.own);
  const merged = own.filter(({ mergedAt }) => inSprint(mergedAt));
  const without = merged.filter((pull) => !sawInTime(pull)).length;
  const waiting = own.filter((pull) => pull.isOpen && !sawInTime(pull)).length;
  const reviewed = new Set(mine.filter(({ pull, submittedAt }) => inSprint(submittedAt) && shared.some(({ number }) => number === pull)).map(({ pull }) => pull)).size;
  const approved = new Set(mine.filter(({ approved: yes, submittedAt }) => yes && inSprint(submittedAt)).map(({ pull }) => pull));
  const reverted = pulls.filter(({ reverts, mergedAt }) => reverts !== null && approved.has(reverts) && inSprint(mergedAt)).length;
  const soFar = reviewed === 0 ? "You haven't reviewed one in this sprint yet. One of another team's counts too." : `You reviewed ${reviewed}.`;
  return {
    checks: [
      {
        goal: ROLE_GOALS.PLATFORM.goals[0]!,
        now: without > 0 ? `${some(without, "pull request")} merged without your review.` : waiting > 0 && !over ? `${soFar} ${waiting} ${waiting === 1 ? "is" : "are"} waiting for you.` : soFar,
        is: without > 0 ? "missed" : reviewed === 0 ? (over ? "missed" : "open") : over ? "done" : waiting > 0 ? "open" : "so far",
      },
      { goal: ROLE_GOALS.PLATFORM.goals[1]!, now: reverted > 0 ? `${reverted} of them ${reverted === 1 ? "was" : "were"} reverted.` : "Nothing was reverted.", is: reverted > 0 ? "missed" : over ? "done" : "so far" },
    ],
    link: { text: "See the pull requests on GitHub", href: `${url}/pulls?q=${encodeURIComponent(`is:pr label:"${SHARED_CODE}"`)}` },
  };
}

/** Null when the platform can't count this role for this repo. `holder` is GitHub's numbers for the accounts of whoever has the role. */
export function roleProgress(role: RoleBadgeKind, repo: RoleRepo, dates: SprintDates, now: Date, holder: readonly string[] = []): RoleProgress | null {
  if (notCounted(role, repo.shared) !== null) return null;
  return role === "TPM" ? forTpm(repo, dates, now) : role === "DEVOPS" ? forDevOps(repo, dates, now) : role === "PLATFORM" ? forPlatform(repo, holder, dates, now) : forSecurity(repo, dates, now);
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

/** Once the sprint is over, and everything held. */
export const isEarned = (progress: RoleProgress | null, { until }: Pick<SprintDates, "until">, now: Date): boolean => progress !== null && until <= now && progress.checks.length > 0 && progress.checks.every(({ is }) => is === "done");
