// Two fake sections for the seed: Tuesday and Friday, with fake fellows split
// between them. The class dates move with the day you seed, so there is always
// an open week with a due date a few days away, whatever the real calendar says.

import type { SectionsInput } from "../homework/sections";
import { HOMEWORK_SEMESTER_SLUG } from "./fake-people";

const HOUR = 60 * 60 * 1000;
const NEW_YORK_HOUR = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", hour: "numeric" });

/** That time on the clock in New York, in winter and in summer. */
function inNewYork(year: number, month: number, day: number, [hour, minute]: [number, number]): Date {
  const winter = new Date(Date.UTC(year, month, day, hour + 5, minute));
  return Number(NEW_YORK_HOUR.format(winter)) === hour ? winter : new Date(winter.getTime() - HOUR);
}

/** The spring semester has started when its classes have, so before January its first day moves with them. */
export function fakeSpringStart(now: Date): string {
  const planned = "2027-01-25";
  // Week 1 is at most 14 days ago.
  const first = new Date(now.getTime() - 14 * 24 * HOUR).toISOString().slice(0, 10);
  return first < planned ? first : planned;
}

export type SectionPeople = { fellows: string[]; tuesdayTas: string[]; fridayTas: string[]; instructors: string[] };

/** `fellows` are GitHub logins, first one to Friday, next to Tuesday, and so on. The first of each, and every third after, is on interview prep. */
export function fakeSections({ fellows, tuesdayTas, fridayTas, instructors }: SectionPeople, now: Date): SectionsInput {
  // Week 3's class is the next Friday or Tuesday, so week 2 has started and is due then.
  const classes = (weekday: number, time: [number, number]) => {
    const today = (weekday - now.getUTCDay() + 7) % 7;
    const at = (days: number) => inNewYork(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days, time);
    const next = at(today) > now ? today : today + 7;
    return Array.from({ length: 13 }, (_, index) => ({ week: index + 1, startsAt: at(next + (index - 2) * 7).toISOString() }));
  };
  const as = <R extends "TA" | "INSTRUCTOR">(role: R, logins: string[]) => logins.map((github) => ({ github, role }));
  const half = (odd: number) => fellows.filter((_, index) => index % 2 === odd).map((github, index) => ({ github, role: "FELLOW" as const, interviewPrep: index % 3 === 0 }));
  return {
    semester: HOMEWORK_SEMESTER_SLUG,
    sections: [
      { name: "Friday 3:00 PM", slug: "friday", track: "web-dev", classes: classes(5, [15, 0]), members: [...half(0), ...as("TA", fridayTas), ...as("INSTRUCTOR", instructors)] },
      { name: "Tuesday 6:30 PM", slug: "tuesday", track: "web-dev", classes: classes(2, [18, 30]), members: [...half(1), ...as("TA", tuesdayTas), ...as("INSTRUCTOR", instructors)] },
    ],
  };
}
