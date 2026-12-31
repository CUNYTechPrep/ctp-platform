// Dates of the homework. A week's homework is due when that section's next
// class starts, so the class dates are the only dates anyone has to set.

export type ClassDate = { week: number; startsAt: Date };

/** When week N is due: the start of the next class after week N's, or null when no later class has a date yet. */
export function dueAt(classes: ClassDate[], week: number): Date | null {
  const later = classes.filter((date) => date.week > week).sort((a, b) => a.week - b.week);
  return later[0]?.startsAt ?? null;
}

/** What dueOf() needs of an item, for one section. */
export const datesIn = (sectionId: string) => ({ closings: { where: { sectionId }, select: { closedAt: true } }, projectDates: { where: { sectionId }, select: { pitchesDueAt: true, votesDueAt: true } } }) as const;

/**
 * When one item is due in a section. A quiz has no date: it's over when an instructor closes it there. Project pitches
 * have two, and the last one is for the item. `closings` and `projectDates` have only that section's, and `classes` too.
 */
export const dueOf = ({ week, quiz, closings, projectDates }: { week: number; quiz: boolean; closings: { closedAt: Date }[]; projectDates: { votesDueAt: Date }[] }, classes: ClassDate[]): Date | null =>
  quiz ? (closings[0]?.closedAt ?? null) : (projectDates[0]?.votesDueAt ?? dueAt(classes, week));

/** The week whose class came last. Before the first class it is the first week. Null when no class has a date. */
export function currentWeek(classes: ClassDate[], now: Date): number | null {
  // By date, because a class can move to after the one of the next week. Two at the same time go by week.
  const inOrder = [...classes].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.week - b.week);
  const past = inOrder.filter(({ startsAt }) => startsAt <= now);
  return (past.at(-1) ?? inOrder[0])?.week ?? null;
}

const DUE = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });

/** "Friday, February 5 at 3:00 PM", always New York time. */
export function formatClassTime(date: Date): string {
  return DUE.format(date).replace(/\u202f/g, " ");
}

const SHORT = { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" } as const;
const SHORT_DUE = new Intl.DateTimeFormat("en-US", SHORT);
const WITH_YEAR = new Intl.DateTimeFormat("en-US", { ...SHORT, year: "numeric" });
const YEAR = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric" });

/** "Fri, Feb 5, 3:00 PM" for lists and tables, with the year when it isn't this one. The long form is for the top of a problem. */
export function shortClassTime(date: Date, now = new Date()): string {
  return (YEAR.format(date) === YEAR.format(now) ? SHORT_DUE : WITH_YEAR).format(date).replace(/\u202f/g, " ");
}

const PARTS = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

/** What a date and time box shows for a moment: the clock in New York, as "2027-02-05T15:00". */
export function toNewYorkClock(date: Date): string {
  const part = Object.fromEntries(PARTS.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}`;
}

/**
 * The moment of a time on the clock in New York. Null for something else, and for the hour that's
 * skipped in March. The hour that comes twice in November is the first one.
 */
export function fromNewYorkClock(clock: string): Date | null {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(clock)) return null;
  for (const hours of [4, 5]) {
    const date = new Date(Date.parse(`${clock}Z`) + hours * 60 * 60 * 1000);
    if (!Number.isNaN(date.getTime()) && toNewYorkClock(date) === clock) return date;
  }
  return null;
}

/** The week in an address, or null when it isn't a plain number. */
export function weekParam(value: string): number | null {
  return /^[1-9]\d?$/.test(value) ? Number(value) : null;
}

/** That week on the page with all of them, open there also when it's done. `section` is for staff, who can pick one. */
export const weekHref = (week: number, section?: string) => `/homework?${section ? `section=${encodeURIComponent(section)}&` : ""}week=${week}#week-${week}`;

/** Where a fellow changes one part of an entry that got "not yet", with the part at the end. */
export const claimPage = (week: number, slug: string) => `/homework/week/${week}/${slug}/claim`;

const LONG_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric" });
const SHORT_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
/** "Thursday, March 4" and "Thu, Mar 4", for something that matters by its day. */
export const longDay = (date: Date) => LONG_DAY.format(date);
export const shortDay = (date: Date) => SHORT_DAY.format(date);

const NEW_YORK = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric" });

/** The last midnight in New York. The clocks change at 2 AM, so midnight can be on the other side of that. */
export function startOfDayInNewYork(now: Date): Date {
  const part = (date: Date, type: string) => Number(NEW_YORK.formatToParts(date).find((item) => item.type === type)!.value);
  const winter = new Date(Date.UTC(part(now, "year"), part(now, "month") - 1, part(now, "day"), 5));
  return part(winter, "hour") === 0 ? winter : new Date(winter.getTime() - 60 * 60 * 1000);
}
