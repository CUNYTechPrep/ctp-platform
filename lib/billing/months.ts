// The months of the billing report, in UTC like the numbers in it. No server code.

const MONTHS = 6;
const NAME = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

export type BillingMonth = { /** Like 2027-03. */ id: string; name: string; /** Days like 2027-03-01, both counted. `to` is today in a month that isn't over. */ from: string; to: string; over: boolean };

const isoDay = (date: Date) => date.toISOString().slice(0, 10);
export const dayInWords = (day: string) => DAY.format(new Date(`${day.slice(0, 10)}T00:00:00Z`));
/** The day before this moment, for an end that isn't counted itself. */
export const lastDayBefore = (end: string) => isoDay(new Date(new Date(end).getTime() - 1));

/** This one first, then the ones before. */
export const billingMonths = (now: Date): BillingMonth[] =>
  Array.from({ length: MONTHS }, (_, back) => {
    const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back + 1, 0));
    return { id: isoDay(first).slice(0, 7), name: NAME.format(first), from: isoDay(first), to: back === 0 ? isoDay(now) : isoDay(last), over: back > 0 };
  });

/** Anything that isn't one of them is this month. */
export const pickMonth = (id: string | undefined, now: Date): BillingMonth => {
  const months = billingMonths(now);
  return months.find((month) => month.id === id) ?? months[0]!;
};
