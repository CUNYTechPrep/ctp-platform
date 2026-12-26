// A fellow's daily limits, for the homework page. What counts comes from the
// files that enforce each limit, so the page can't say something else.

import type { Db } from "../auth/store";
import { DRAWINGS_A_DAY, drawingsOfToday } from "./describe-drawing";
import { HINTS_A_DAY, hintsOfToday } from "./hints";
import { MESSAGES_A_DAY } from "./interview-state";
import { messagesOfToday } from "./interviewer";
import { quotaOf, type Quota } from "./quota";
import { LOGS_A_DAY, logsOfToday } from "./read-log";
import { startOfDayInNewYork } from "./weeks";

export type DayLimit = { name: string; quota: Quota; /** When each one was. */ times: Date[] };

const ONLY_TIMES = { select: { createdAt: true }, orderBy: { createdAt: "asc" } } as const;

/** `userId` has to be the one who's signed in. */
export async function loadLimitsToday(db: Db, userId: string, now: Date): Promise<DayLimit[]> {
  const start = startOfDayInNewYork(now);
  // A day and a half later is tomorrow, also when the clocks change.
  const end = startOfDayInNewYork(new Date(start.getTime() + 36 * 60 * 60 * 1000));
  const [messages, hints, drawings, logs] = await Promise.all([
    db.chatMessage.findMany({ where: messagesOfToday(userId, false, now), ...ONLY_TIMES }),
    db.hint.findMany({ where: hintsOfToday(userId, now), ...ONLY_TIMES }),
    db.drawingAsk.findMany({ where: drawingsOfToday(userId, now), ...ONLY_TIMES }),
    db.logRead.findMany({ where: logsOfToday(userId, now), ...ONLY_TIMES }),
  ]);
  const limit = (name: string, limit: number, rows: { createdAt: Date }[]): DayLimit => {
    const times = rows.map(({ createdAt }) => createdAt);
    return { name, times, quota: quotaOf({ limit, used: times.length, start, end, now, since: times[0] }) };
  };
  return [limit("Interviewer messages", MESSAGES_A_DAY, messages), limit("Hints", HINTS_A_DAY, hints), limit("Drawings you describe", DRAWINGS_A_DAY, drawings), limit("Agent logs", LOGS_A_DAY, logs)];
}
