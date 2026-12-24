// Dates of the homework. A week's homework is due when that section's next
// class starts, so the class dates are the only dates anyone has to set.

export type ClassDate = { week: number; startsAt: Date };

/** When week N is due: the start of the next class after week N's, or null when no later class has a date yet. */
export function dueAt(classes: ClassDate[], week: number): Date | null {
  const later = classes.filter((date) => date.week > week).sort((a, b) => a.week - b.week);
  return later[0]?.startsAt ?? null;
}

/** The week whose class came last. Before the first class it is the first week. Null when no class has a date. */
export function currentWeek(classes: ClassDate[], now: Date): number | null {
  const inOrder = [...classes].sort((a, b) => a.week - b.week);
  const past = inOrder.filter(({ startsAt }) => startsAt <= now);
  return (past.at(-1) ?? inOrder[0])?.week ?? null;
}

const DUE = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });

/** "Friday, February 5 at 3:00 PM", always New York time. */
export function formatClassTime(date: Date): string {
  return DUE.format(date).replace(/\u202f/g, " ");
}

/** The week in an address, or null when it isn't a plain number. */
export function weekParam(value: string): number | null {
  return /^[1-9]\d?$/.test(value) ? Number(value) : null;
}

const NEW_YORK = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric" });

/** The last midnight in New York. The clocks change at 2 AM, so midnight can be on the other side of that. */
export function startOfDayInNewYork(now: Date): Date {
  const part = (date: Date, type: string) => Number(NEW_YORK.formatToParts(date).find((item) => item.type === type)!.value);
  const winter = new Date(Date.UTC(part(now, "year"), part(now, "month") - 1, part(now, "day"), 5));
  return part(winter, "hour") === 0 ? winter : new Date(winter.getTime() - 60 * 60 * 1000);
}
