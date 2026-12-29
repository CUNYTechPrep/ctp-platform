// How long someone stays signed in: a week after their last visit, and a month after signing in at most.

const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_DAYS = 7;
/** However often they come back, they sign in again after this. */
export const LONGEST_DAYS = 30;

export const lastEnd = (createdAt: Date): Date => new Date(createdAt.getTime() + LONGEST_DAYS * DAY_MS);

/** Whether a visit now moves the end by a day or more. */
export function canRenew({ createdAt, expiresAt }: { createdAt: Date; expiresAt: Date }, now = new Date()): boolean {
  const next = Math.min(now.getTime() + SESSION_DAYS * DAY_MS, lastEnd(createdAt).getTime());
  return next - expiresAt.getTime() >= DAY_MS;
}
