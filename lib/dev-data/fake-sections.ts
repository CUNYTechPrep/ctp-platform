// Two fake sections for the seed: Tuesday and Friday, with fake fellows split
// between them. The class dates move with the day you seed, so there is always
// an open week with a due date a few days away, whatever the real calendar says.

import type { SectionsInput } from "../homework/sections";
import { CURRENT_COHORT_SLUG } from "./fake-people";

const DAY = 24 * 60 * 60 * 1000;

export type SectionPeople = { fellows: string[]; tuesdayTa: string; fridayTa: string; instructor: string };

/** `fellows` are GitHub logins, first one to Friday, next to Tuesday, and so on. */
export function fakeSections({ fellows, tuesdayTa, fridayTa, instructor }: SectionPeople, now: Date): SectionsInput {
  // Week 3's class is the next Friday or Tuesday, so week 2 has started and is due then.
  const classes = (weekday: number, hourUtc: number) => {
    const next = new Date(now);
    next.setUTCDate(now.getUTCDate() + ((weekday - now.getUTCDay() + 7) % 7));
    next.setUTCHours(hourUtc, hourUtc === 23 ? 30 : 0, 0, 0);
    if (next <= now) next.setUTCDate(next.getUTCDate() + 7);
    return Array.from({ length: 13 }, (_, index) => ({ week: index + 1, startsAt: new Date(next.getTime() + (index - 2) * 7 * DAY).toISOString() }));
  };
  const half = (odd: number) => fellows.filter((_, index) => index % 2 === odd).map((github) => ({ github, role: "FELLOW" as const }));
  return {
    cohort: CURRENT_COHORT_SLUG,
    sections: [
      { name: "Friday 3:00 PM", slug: "friday", classes: classes(5, 20), members: [...half(0), { github: fridayTa, role: "TA" }, { github: instructor, role: "INSTRUCTOR" }] },
      { name: "Tuesday 6:30 PM", slug: "tuesday", classes: classes(2, 23), members: [...half(1), { github: tuesdayTa, role: "TA" }, { github: instructor, role: "INSTRUCTOR" }] },
    ],
  };
}
