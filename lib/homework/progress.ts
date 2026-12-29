// Where homework stands, for pages and components. Nothing here reads the database.

import type { HomeworkWeek, Progress, WeekItem } from "./fellow";

/** Late work counts, and so does being excused. */
export const isSettled = (progress: Progress) => progress === "turned-in" || progress === "turned-in-late" || progress === "excused";

/** They didn't do it before it was over, and nobody can anymore. */
export const missedQuiz = ({ quiz, progress }: Pick<WeekItem, "quiz" | "progress">) => quiz && progress === "past-due";

/** What's past due and can still come in, the oldest week first. */
export const stillOpen = (weeks: HomeworkWeek[]) =>
  [...weeks].sort((a, b) => a.week - b.week).flatMap(({ week, due, items }) => items.filter((item) => item.progress === "past-due" && !missedQuiz(item)).map((item) => ({ week, due, item })));
