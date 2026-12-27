// Whether a cohort is still going.

import { dayInNewYork } from "./ai/key-dates";

const DAY_MS = 24 * 60 * 60 * 1000;

/** A cohort's last day counts, in every time zone. One without an end is still going. */
export const isGoingOn = ({ endsOn }: { endsOn: Date | null }, now: Date) => endsOn === null || endsOn.getTime() + 2 * DAY_MS > now.getTime();
/** The same, for a query on cohorts. */
export const goingOn = (now: Date) => ({ OR: [{ endsOn: null }, { endsOn: { gt: new Date(now.getTime() - 2 * DAY_MS) } }] });

/** Like 2027-05-14, for a day without a time. */
export const isoDay = (day: Date) => day.toISOString().slice(0, 10);
/** The last day has come, in New York. Until then nobody can finish the cohort. */
export const lastDayCame = ({ endsOn }: { endsOn: Date | null }, now: Date) => endsOn !== null && isoDay(endsOn) <= dayInNewYork(now);

/** The sections someone looks after now, as a TA or an instructor. */
export const looksAfter = (now: Date) => ({ role: { in: ["TA" as const, "INSTRUCTOR" as const] }, section: { cohort: goingOn(now) } });
