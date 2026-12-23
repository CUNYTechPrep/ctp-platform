// Turns a team's facts into the Slack message. The counts and lists come from
// here, never from Haiku. Pure, so it is unit tested.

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

const dueWeek = (feature) => ` (Week ${feature.week})`;
const numbers = (features) => features.slice(0, 2).map((feature) => `#${feature.number}`).join(" and ");

/**
 * What the brief says without Haiku.
 * @param {Facts} facts @returns {Words}
 */
export function plainWords(facts) {
  const isToday = facts.next.day === facts.today;
  const weekday = longDay(facts.next.day).split(",")[0];
  if (facts.total === 0) {
    return {
      summary: "There are no planned features on the board yet.",
      question: "What are you building, and which week is each piece due?",
    };
  }
  if (facts.left === 0) {
    return {
      summary: "Every planned feature is closed.",
      question: "Does it all work in the running app, and what's worth adding before demo night?",
    };
  }
  if (facts.late.length > 0) {
    return {
      summary: `${plural(facts.late.length, "planned feature is", "planned features are")} late.`,
      question: `What does #${facts.late[0].number} need to work by ${isToday ? "today's class" : weekday}, and should something else move to make room?`,
    };
  }
  if (facts.noWeek.length > 0) {
    return {
      summary: `Nothing is late, but ${plural(facts.noWeek.length, "feature has", "features have")} no due week.`,
      question: `Which week is ${numbers(facts.noWeek)} due?`,
    };
  }
  if (facts.dueNow.length > 0) {
    return {
      summary: `Nothing is late, and ${plural(facts.dueNow.length, "feature is", "features are")} due this week.`,
      question: `Can you show ${numbers(facts.dueNow)} working in the app ${isToday ? "in class today" : `on ${weekday}`}?`,
    };
  }
  const upcoming = facts.dueNext[0];
  return {
    summary: "Nothing is late, and nothing is due this week.",
    question: upcoming ? `What's the first thing that could slow down #${upcoming.number}?` : "What can you start early, while there's room?",
  };
}

const classLine = ({ today, next }) => (next.day === today ? `Week ${next.week} is today.` : `Next class is Week ${next.week}, ${longDay(next.day)}.`);

/**
 * The message in Slack's own markup.
 * @param {Facts} facts @param {Words} [words]
 */
export function slackMessage(facts, words = plainWords(facts)) {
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
      lines.push(`• *Moved:* ${list(facts.moved, (feature) => ` (Week ${feature.from} to ${feature.week === null ? "no week" : `Week ${feature.week}`})`)}`);
    }
    if (facts.noWeek.length > 0) lines.push(`• *Needs a due week:* ${list(facts.noWeek)}`);
    lines.push(`• *Burndown:* ${plural(facts.left, "feature")} left, ${plural(facts.classesLeft, "class", "classes")} left`);
  }
  lines.push(`*Ask at standup:* ${escapeSlack(words.question)}`);
  return lines.join("\n");
}
