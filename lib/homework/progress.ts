// Where homework stands, for pages and components. Nothing here reads the database.

import type { HomeworkWeek, Progress, WeekItem } from "./fellow";

/** Late work counts, and so does being excused. */
export const isSettled = (progress: Progress) => progress === "turned-in" || progress === "turned-in-late" || progress === "excused";

/** A quiz, or picking a project, that they didn't do before it was over. Nobody can anymore. */
export const missedIt = ({ quiz, closes, progress }: Pick<WeekItem, "quiz" | "closes" | "progress">) => (quiz || closes !== undefined) && progress === "past-due";

/** What's past due and can still come in, the oldest week first. */
export const stillOpen = (weeks: HomeworkWeek[]) =>
  [...weeks].sort((a, b) => a.week - b.week).flatMap(({ week, due, items }) => items.filter((item) => item.progress === "past-due" && !missedIt(item)).map((item) => ({ week, due, item })));
