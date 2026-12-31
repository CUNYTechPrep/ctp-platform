// The homework of a week as steps, for the bar on top of a problem. Nothing here reads the database.

import type { HomeworkWeek } from "./fellow";
import type { HomeworkKindName } from "./problem-files";
import { isSettled } from "./progress";

const STEP: Record<HomeworkKindName, string> = { CODE: "Coding", WRITING: "Writing", TICK: "To do", ENTRY: "Weekly entry", REPO: "Interview prep", QUESTIONS: "Questions", PITCH: "Project", TOUR: "Tour" };

/** What a piece of homework is called in the bar, in a word or two. */
export const stepName = ({ kind, quiz, drawn = false }: { kind: HomeworkKindName; quiz: boolean; drawn?: boolean }) => (quiz ? "Quiz" : kind === "WRITING" && drawn ? "Design" : STEP[kind]);

/** The same as BarStep in components/ctp/top-bar.tsx. */
export type Step = { text: string; is: "done" | "here" | "ahead"; href?: string };

/**
 * One step for each piece of homework in the week, in the order of the week's list. Done means the same as there: turned in, also late, or excused.
 * Two of a kind get a number. A Part 2 that isn't open yet has no link, and nothing says what it is.
 */
export function stepsOf({ week, items, waiting }: Pick<HomeworkWeek, "week" | "items" | "waiting">, slug: string): Step[] {
  const names = items.map(stepName);
  const numbered = (name: string, at: number) => (names.indexOf(name) === names.lastIndexOf(name) ? name : `${name} ${names.slice(0, at + 1).filter((one) => one === name).length}`);
  return [
    ...items.map((item, at): Step => ({ text: numbered(names[at]!, at), is: item.slug === slug ? "here" : isSettled(item.progress) ? "done" : "ahead", href: `/homework/week/${week}/${item.slug}` })),
    ...(waiting.length > 0 ? [{ text: "Part 2", is: "ahead" } satisfies Step] : []),
  ];
}
