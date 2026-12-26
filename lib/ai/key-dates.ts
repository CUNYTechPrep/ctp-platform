// The last day of a router key. A key works through that whole day in New York.

import { startOfDayInNewYork } from "../homework/weeks";

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const IN_WORDS = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium" });
const MAX_YEARS = 5;

/** "2027-05-15", the way a date box has it. */
export const dayInNewYork = (date: Date) => DAY.format(date);

/** Where the form starts: the next May 15, when a cohort is over. On that day itself it's next year's. */
export function nextMiddleOfMay(now: Date): string {
  const today = dayInNewYork(now);
  const year = Number(today.slice(0, 4));
  return today < `${year}-05-15` ? `${year}-05-15` : `${year + 1}-05-15`;
}

/** The last day the form takes, so a typo in the year doesn't make a key for a thousand years. */
export const latestDay = (now: Date) => `${Number(dayInNewYork(now).slice(0, 4)) + MAX_YEARS}-12-31`;

/** The moment a key with this last day stops: the midnight after it. Null for a day that doesn't exist, is over or is too far away. */
export function stopsAfter(day: string, now: Date): Date | null {
  const noon = new Date(`${day}T17:00:00Z`);
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || Number.isNaN(noon.getTime()) || noon.toISOString().slice(0, 10) !== day) return null;
  if (day < dayInNewYork(now) || day > latestDay(now)) return null;
  return startOfDayInNewYork(new Date(noon.getTime() + 24 * 60 * 60 * 1000));
}

/** "May 15, 2027". The moment itself is the start of the next day. */
export const lastDay = (expires?: string) => (expires ? IN_WORDS.format(new Date(new Date(expires).getTime() - 1)) : "No last day");

/** "works until May 15, 2027", or that it's over. Null without an end. */
function untilInWords(expires: string | undefined, now: Date): string | null {
  if (!expires) return null;
  const last = lastDay(expires);
  return new Date(expires) <= now ? `stopped working after ${last}` : `works until ${last}`;
}

type Standing = { expires?: string; state?: "paused" | "off" };
/** What comes after the key's name: that it's stopped, or its last day. Null for a key that just works. */
export const standing = ({ expires, state }: Standing, now: Date) => (state === "off" ? "is turned off" : state === "paused" ? "is paused" : untilInWords(expires, now));
/** For a table that has the last day in its own column. Null for a key that works. */
export const stopped = ({ expires, state }: Standing, now: Date) => (state === "off" ? "is turned off" : state === "paused" ? "is paused" : works({ expires }, now) ? null : "stopped working");
export const works = ({ expires, state }: Standing, now: Date) => !state && (!expires || new Date(expires) > now);
