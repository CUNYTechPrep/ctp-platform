// Counts a team's planned features against the class calendar, and adds its open
// pull requests. Pure, so it is unit tested. It never looks at who opened, closed
// or was assigned an issue: the brief is about a team's plan, not about a person.

import { LAST_WEEK, nextClass, previousBrief, slot } from "./calendar.mjs";
import { teamPullRequests } from "./pull-requests.mjs";
import { FEATURE_LABEL } from "./teams.mjs";

/**
 * @typedef {{ number: number, title: string, url: string, open: boolean, closedAt: string | null, week: number | null, labels: string[] }} Feature
 * @typedef {{ id: number, number: number, kind: "milestoned" | "demilestoned", week: number | null, at: string }} Move
 */

/** The class week in a milestone's title: 5 for "Week 5" or "Week 5: access control". */
export function weekOf(title) {
  const week = Number(/^\s*week\s+(\d{1,2})\b/i.exec(title ?? "")?.[1]);
  return week >= 1 && week <= LAST_WEEK ? week : null;
}

/**
 * GitHub issues as planned features. Pull requests, other kinds of issues, and
 * issues closed as not planned or as a duplicate are left out.
 * @returns {Feature[]}
 */
export function toFeatures(issues) {
  return issues
    .filter((issue) => !issue.pull_request && !(issue.state === "closed" && ["not_planned", "duplicate"].includes(issue.state_reason)))
    .map((issue) => ({
      number: issue.number,
      title: issue.title,
      url: issue.html_url,
      open: issue.state === "open",
      closedAt: issue.closed_at ?? null,
      week: weekOf(issue.milestone?.title),
      labels: issue.labels.map((label) => (typeof label === "string" ? label : label.name).toLowerCase()),
    }))
    .filter((feature) => feature.labels.includes(FEATURE_LABEL));
}

/** @returns {Move[]} */
export function toMoves(events) {
  return events
    .filter((event) => (event.event === "milestoned" || event.event === "demilestoned") && event.issue)
    .map((event) => ({ id: event.id, number: event.issue.number, kind: event.event, week: weekOf(event.milestone?.title), at: event.created_at }));
}

/**
 * The week a feature had before the first change in the list, or null if it had
 * none. Changing a milestone makes two events, often in the same second: the old
 * one off and the new one on. When several are, the lowest id came first.
 * @param {Move[]} moves
 */
function weekBefore(moves) {
  const firstTime = moves.reduce((first, move) => (move.at < first ? move.at : first), moves[0].at);
  const removals = moves.filter((move) => move.at === firstTime && move.kind === "demilestoned");
  return removals.sort((a, b) => a.id - b.id)[0]?.week ?? null;
}

/**
 * @param {{ section: "tuesday" | "friday", name: string, labels: string[] }} team
 * @param {{ today: string, features: Feature[], moves: Move[] | null, pullRequests?: import("./pull-requests.mjs").PullRequest[] }} input
 * `moves` is null when GitHub's list of changes couldn't be read back far enough.
 */
export function teamFacts(team, { today, features, moves, pullRequests = [] }) {
  const next = nextClass(team.section, today);
  if (!next) return null;
  const since = previousBrief(team.section, today);
  // Each brief covers one scheduled time to the next, however late it runs, so nothing is new twice.
  const isRecent = (time) => since !== null && time > since && time <= slot(today);
  const byWeek = (a, b) => (a.week ?? 99) - (b.week ?? 99) || a.number - b.number;
  const mine = features.filter((feature) => feature.labels.some((label) => team.labels.includes(label))).sort(byWeek);
  const open = mine.filter((feature) => feature.open);
  const done = mine.filter((feature) => !feature.open);

  const moved = mine.flatMap((feature) => {
    const recent = (moves ?? []).filter((move) => move.number === feature.number && isRecent(move.at));
    if (!feature.open || recent.length === 0) return [];
    const from = weekBefore(recent);
    return from !== null && from !== feature.week ? [{ ...feature, from }] : [];
  });

  return {
    team: team.name,
    today,
    next,
    total: mine.length,
    done,
    newlyDone: done.filter((feature) => feature.closedAt && isRecent(feature.closedAt)),
    late: open.filter((feature) => feature.week !== null && feature.week < next.week),
    dueNow: open.filter((feature) => feature.week === next.week),
    dueNext: open.filter((feature) => feature.week === next.week + 1),
    noWeek: open.filter((feature) => feature.week === null),
    moved,
    movesUnknown: moves === null,
    pullRequests: teamPullRequests(team, pullRequests, isRecent),
    left: open.length,
    classesLeft: LAST_WEEK - next.week + 1,
  };
}

/** @typedef {NonNullable<ReturnType<typeof teamFacts>>} Facts */
