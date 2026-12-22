// Two fake sections for the seed: Tuesday and Friday, with fake fellows split
// between them. The class dates move with the day you seed, so there is always
// an open week with a due date a few days away, whatever the real calendar says.

import type { SectionsInput } from "../homework/sections";
import { CURRENT_COHORT_SLUG } from "./fake-people";

const DAY = 24 * 60 * 60 * 1000;

export type SectionPeople = { fellows: string[]; tuesdayTa: string; fridayTa: string; instructor: string };

/** `fellows` are GitHub logins, first one to Friday, next to Tuesday, and so on. */
export function fakeSections({ fellows, tuesdayTa, fridayTa, instructor }: SectionPeople, now: Date): SectionsInput {
  // Week 2 has started and week 3's class is 3 (Friday) or 4 (Tuesday) days away.
  const classes = (daysToWeek3: number, hourUtc: number) =>
    Array.from({ length: 13 }, (_, index) => {
      const date = new Date(now.getTime() + (daysToWeek3 + (index - 2) * 7) * DAY);
      date.setUTCHours(hourUtc, hourUtc === 23 ? 30 : 0, 0, 0);
      return { week: index + 1, startsAt: date.toISOString() };
    });
  const half = (odd: number) => fellows.filter((_, index) => index % 2 === odd).map((github) => ({ github, role: "FELLOW" as const }));
  return {
    cohort: CURRENT_COHORT_SLUG,
    sections: [
      { name: "Friday 3:00 PM", slug: "friday", classes: classes(3, 20), members: [...half(0), { github: fridayTa, role: "TA" }, { github: instructor, role: "INSTRUCTOR" }] },
      { name: "Tuesday 6:30 PM", slug: "tuesday", classes: classes(4, 23), members: [...half(1), { github: tuesdayTa, role: "TA" }, { github: instructor, role: "INSTRUCTOR" }] },
    ],
  };
}
