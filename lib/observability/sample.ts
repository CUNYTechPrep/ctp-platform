// Made-up numbers for the platform dashboard on your own computer, where nothing is counted. The page says so on each card.
// They're the same for the same day.

import { PROBLEMS, type Problem } from "../problems";
import { MEASURES } from "./page-speed";
import type { BrowserSpeed, Counts, FlagUse, Speed, Use } from "./read-counts";
import type { ProblemCounts } from "./read-problems";

/** How many a day, how many of a thousand fail, and how long they take. */
const ROUTES: { route: string; kind: Use["kind"]; daily: number; fails: number; middle: number; slow: number }[] = [
  { route: "/", kind: "page", daily: 140, fails: 0, middle: 60, slow: 180 },
  { route: "/me", kind: "page", daily: 120, fails: 2, middle: 140, slow: 420 },
  { route: "/homework", kind: "page", daily: 95, fails: 0, middle: 170, slow: 510 },
  { route: "/homework/week/[week]/[slug]", kind: "page", daily: 210, fails: 4, middle: 230, slow: 890 },
  { route: "/homework/review", kind: "page", daily: 25, fails: 12, middle: 480, slow: 2100 },
  { route: "/people", kind: "page", daily: 60, fails: 0, middle: 190, slow: 640 },
  { route: "/people/[id]", kind: "page", daily: 80, fails: 1, middle: 150, slow: 430 },
  { route: "/api/homework/items/[id]/draft", kind: "action", daily: 900, fails: 3, middle: 90, slow: 310 },
  { route: "/api/homework/items/[id]/submit", kind: "action", daily: 30, fails: 5, middle: 130, slow: 460 },
  { route: "/api/homework/items/[id]/chat", kind: "action", daily: 110, fails: 25, middle: 1900, slow: 6400 },
  { route: "/api/me/profile", kind: "action", daily: 12, fails: 0, middle: 160, slow: 390 },
];

/** Between 0.6 and 1.4, always the same for the same words. */
function wobble(words: string): number {
  let hash = 7;
  for (const letter of words) hash = (Math.imul(hash, 31) + letter.charCodeAt(0)) >>> 0;
  return 0.6 + (hash % 1000) / 1250;
}

/** What the browser adds to the server's time. A click doesn't wait for the page, so that one is on its own. */
const IN_BROWSER = { firstContent: (ms: number) => ms + 210, mainContent: (ms: number) => ms * 1.3 + 380, response: (ms: number) => 24 + ms / 8 };

export function sampleCounts(days: readonly string[]): Counts {
  const uses = days.flatMap((day) =>
    ROUTES.flatMap(({ route, kind, daily, fails }): Use[] => {
      const count = Math.round(daily * wobble(`${day}${route}`));
      const failed = Math.round((count * fails * wobble(`${route}${day}`)) / 1000);
      return [{ day, route, kind, result: "ok" as const, count: count - failed }, ...(failed > 0 ? [{ day, route, kind, result: "failed" as const, count: failed }] : [])];
    }),
  );
  const speeds = ROUTES.map(({ route, kind, middle, slow }): Speed => ({ route, kind, middle, slow, count: uses.filter((use) => use.route === route).reduce((all, use) => all + use.count, 0) }));
  // Most pages are opened with a link from another one, and those aren't measured in the browser.
  const browser = speeds.filter(({ kind }) => kind === "page").flatMap((speed) => MEASURES.map((measure): BrowserSpeed => ({ ...speed, measure, middle: IN_BROWSER[measure](speed.middle), slow: IN_BROWSER[measure](speed.slow), count: Math.round(speed.count / 3) })));
  return { state: "sample", uses, speeds, browser };
}

const SAMPLE_PROBLEMS: [Problem, number][] = [
  ["router.chat.no_answer", 17],
  ["app.error.uncaught", 6],
  ["events.event.not_saved", 3],
  ["email.person.not_sent", 1],
];
export const sampleProblems = (): ProblemCounts => ({ state: "sample", problems: SAMPLE_PROBLEMS.map(([problem, count]) => ({ problem, says: PROBLEMS[problem], count })) });

/** Checks of one flag, as if it had this rollout all along. */
export const sampleFlagUses = (days: readonly string[], key: string, percent: number): FlagUse[] =>
  days.flatMap((day) => {
    const all = Math.round(160 * wobble(`${day}${key}`));
    const on = Math.round((all * percent) / 100);
    return [{ day, key, on: true, count: on }, { day, key, on: false, count: all - on }].filter(({ count }) => count > 0);
  });
