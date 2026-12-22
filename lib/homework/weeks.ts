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

const NEW_YORK = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", hour: "numeric", minute: "numeric", second: "numeric" });

/** The last midnight in New York. Right on every day but the two when the clocks change, when it can be an hour off. */
export function startOfDayInNewYork(now: Date): Date {
  const part = (type: string) => Number(NEW_YORK.formatToParts(now).find((item) => item.type === type)!.value);
  return new Date(now.getTime() - ((part("hour") * 60 + part("minute")) * 60 + part("second")) * 1000 - now.getMilliseconds());
}
