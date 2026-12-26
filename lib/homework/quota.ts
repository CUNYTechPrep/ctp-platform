// How far someone is with a limit, and where they end up at this pace. No server
// code, so the graph and its stories can use it.

export type Quota = {
  limit: number;
  start: Date;
  /** When it starts over. */
  end: Date;
  now: Date;
  /** The first moment that counts for the pace. */
  since: Date;
  used: number;
  /** Used at the end, if they go on like this. */
  projected: number;
  /** When it would be used up, if that's before it starts over. */
  runsOut: Date | null;
  warning: "out" | "close" | "on-pace" | null;
};

const HOUR = 60 * 60 * 1000;
/** Close to running out, as a part of the limit. */
const CLOSE = 0.8;
/** Before this, a pace says little: three hints in five minutes aren't a day of hints. */
const ENOUGH = 0.5;

/** The pace goes from `since` until now, and over at least an hour. */
export function quotaOf({ limit, used, start, end, now, since = start }: { limit: number; used: number; start: Date; end: Date; now: Date; since?: Date }): Quota {
  const pace = used / Math.max(now.getTime() - since.getTime(), HOUR);
  const projected = used + pace * Math.max(end.getTime() - now.getTime(), 0);
  const runsOut = used < limit && projected >= limit ? new Date(now.getTime() + (limit - used) / pace) : null;
  const warning = used >= limit ? "out" : used >= limit * CLOSE ? "close" : runsOut && used >= limit * ENOUGH ? "on-pace" : null;
  return { limit, start, end, now, since, used, projected, runsOut, warning };
}
