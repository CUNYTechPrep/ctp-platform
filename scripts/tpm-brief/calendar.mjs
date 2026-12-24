// The class calendar for spring 2027, and what day it is in it. Pure, so it is
// unit tested. Dates are New York dates as YYYY-MM-DD. If a class moves, change
// it here and run the Milestones workflow again (docs/tpm-brief.md).

export const LAST_WEEK = 13;

/** @typedef {"tuesday" | "friday"} Section */

/** @type {{ week: number, tuesday: string, friday: string }[]} */
export const CLASSES = [
  { week: 1, tuesday: "2027-02-02", friday: "2027-01-29" },
  { week: 2, tuesday: "2027-02-09", friday: "2027-02-05" },
  { week: 3, tuesday: "2027-02-16", friday: "2027-02-19" },
  { week: 4, tuesday: "2027-02-23", friday: "2027-02-26" },
  { week: 5, tuesday: "2027-03-02", friday: "2027-03-05" },
  { week: 6, tuesday: "2027-03-09", friday: "2027-03-12" },
  { week: 7, tuesday: "2027-03-16", friday: "2027-03-19" },
  { week: 8, tuesday: "2027-03-23", friday: "2027-03-26" },
  { week: 9, tuesday: "2027-03-30", friday: "2027-04-02" },
  { week: 10, tuesday: "2027-04-06", friday: "2027-04-09" },
  { week: 11, tuesday: "2027-04-13", friday: "2027-04-16" },
  { week: 12, tuesday: "2027-05-04", friday: "2027-05-07" },
  { week: 13, tuesday: "2027-05-11", friday: "2027-05-14" },
];

/** Teams form and write their feature lists in this week, so briefs start here. */
export const FIRST_BRIEF_WEEK = 2;

/** No class and no briefs, first and last day included. */
const BREAK = { from: "2027-04-19", to: "2027-04-30" };

/** The time of day the workflow runs, in UTC. The same as the cron line in .github/workflows/tpm-brief.yml. */
export const RUN_TIME_UTC = "14:17";

const asDate = (day) => new Date(`${day}T12:00:00Z`);

/** @param {string} day @param {number} count */
export function addDays(day, count) {
  const date = asDate(day);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

/** Today's date in New York. */
export function newYorkDay(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** @param {string} value */
export const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(asDate(value).getTime()) && asDate(value).toISOString().startsWith(value);

/** "Tuesday, March 9" */
export const longDay = (day) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" }).format(asDate(day));

const weekday = (day) => asDate(day).getUTCDay();

/**
 * The section's next class, today's included. Null after the last one.
 * @param {Section} section @param {string} day
 */
export function nextClass(section, day) {
  const found = CLASSES.find((entry) => entry[section] >= day);
  return found ? { week: found.week, day: found[section] } : null;
}

/**
 * Whether a section gets a brief on this day: every Tuesday and Friday from its
 * Week 2 class to its last class, with spring break off. One of the two days is
 * the section's own class, the other is its midweek check.
 * @param {Section} section @param {string} day
 */
export function isBriefDay(section, day) {
  if (weekday(day) !== 2 && weekday(day) !== 5) return false;
  if (day >= BREAK.from && day <= BREAK.to) return false;
  const first = CLASSES.find((entry) => entry.week === FIRST_BRIEF_WEEK)[section];
  const last = CLASSES.find((entry) => entry.week === LAST_WEEK)[section];
  return day >= first && day <= last;
}

/** The time a day's brief is scheduled for, as an ISO time. */
export const slot = (day) => `${day}T${RUN_TIME_UTC}:00Z`;

/**
 * When the brief before this one was scheduled, as an ISO time. Null for the first.
 * @param {Section} section @param {string} day
 */
export function previousBrief(section, day) {
  for (let back = 1; back <= 21; back += 1) {
    const earlier = addDays(day, -back);
    if (isBriefDay(section, earlier)) return slot(earlier);
  }
  return null;
}
