// Turns a team's facts into the Slack message. The counts and lists come from
// here, never from Haiku. Pure, so it is unit tested.

import { standupWords, waitingOn as parts } from "../../lib/team-plan/rules.ts";
import { longDay } from "./calendar.mjs";

/** @typedef {import("./facts.mjs").Facts} Facts */
/** @typedef {{ summary: string, question: string }} Words */

const MOST_LISTED = 5;
const LONGEST_TITLE = 80;

/** Slack reads &, < and > as markup, so an issue title could ping a channel or fake a link. */
export const escapeSlack = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

function link(feature) {
  const title = feature.title.replace(/\s+/g, " ").trim();
  const short = title.length > LONGEST_TITLE ? `${title.slice(0, LONGEST_TITLE - 1).trimEnd()}…` : title;
  // A | or a * in a title would end the link's text or the bold.
  return `<${feature.url}|#${feature.number} ${escapeSlack(short).replace(/[|*_~`]/g, " ")}>`;
}

function list(features, note = () => "") {
  const shown = features.slice(0, MOST_LISTED).map((feature) => link(feature) + note(feature));
  const rest = features.length - shown.length;
  return shown.join(", ") + (rest > 0 ? `, and ${rest} more` : "");
}

/** What a pull request is waiting on, in a few words. */
export const waitingOn = (pull) => parts(pull).join(", ") || "review comments all resolved";

const dueWeek = (feature) => ` (Week ${feature.week})`;
/**
 * What the brief says without Haiku.
 * @param {Facts} facts @returns {Words}
 */
export const plainWords = (facts) => standupWords(facts, { isToday: facts.next.day === facts.today, weekday: longDay(facts.next.day).split(",")[0] });

const classLine = ({ today, next }) => (next.day === today ? `Week ${next.week} is today.` : `Next class is Week ${next.week}, ${longDay(next.day)}.`);

/**
 * The message in Slack's own markup.
 * @param {Facts} facts @param {Words} [words] @param {string | null} [planUrl] The page with the whole plan.
 */
export function slackMessage(facts, words = plainWords(facts), planUrl = null) {
  const lines = [
    `*${escapeSlack(facts.team)}: brief for ${longDay(facts.today)}*`,
    `${classLine(facts)} ${escapeSlack(words.summary)}`,
  ];
  if (facts.total > 0) {
    const fresh = facts.newlyDone.length > 0 ? `. New: ${list(facts.newlyDone)}` : "";
    lines.push(`• *Done:* ${facts.done.length} of ${facts.total}${fresh}`);
    lines.push(`• *Late:* ${facts.late.length > 0 ? list(facts.late, dueWeek) : "nothing"}`);
    const next = [...facts.dueNow, ...facts.dueNext];
    lines.push(`• *Next:* ${next.length > 0 ? list(next, dueWeek) : "nothing due this week or next"}`);
    if (facts.moved.length > 0) {
      lines.push(`• *Moved:* ${list(facts.moved, (feature) => ` (Week ${feature.from} to ${feature.week === null ? "the Backlog" : `Week ${feature.week}`})`)}`);
    }
    if (facts.movesUnknown) lines.push("• *Moved:* too many changes on GitHub to tell");
    if (facts.noWeek.length > 0) lines.push(`• *In the Backlog:* ${plural(facts.noWeek.length, "feature")}`);
    lines.push(`• *Burndown:* ${plural(facts.left, "feature")} left, ${plural(facts.classesLeft, "class", "classes")} left`);
  }
  if (facts.pullRequests.length > 0) {
    lines.push(`• *Open pull requests:* ${facts.pullRequests.length}`);
    for (const pull of facts.pullRequests.slice(0, MOST_LISTED)) lines.push(`    ◦ ${link(pull)}: ${waitingOn(pull)}`);
    if (facts.pullRequests.length > MOST_LISTED) lines.push(`    ◦ and ${facts.pullRequests.length - MOST_LISTED} more`);
  }
  lines.push(`*Ask at standup:* ${escapeSlack(words.question)}`);
  if (planUrl) lines.push(`<${planUrl}|Open your team's plan>`);
  return lines.join("\n");
}
