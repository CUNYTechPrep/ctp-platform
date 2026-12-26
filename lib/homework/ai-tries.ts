// How often someone asked Haiku today, answered or not. Every other limit counts what they
// got, and gives a try back when nothing came of it. This one never does, so there's always
// an end to it. It has a number and a day, and nothing about what was asked or why it went the
// way it did.

import type { Prisma } from "../../generated/prisma/client";
import { startOfDayInNewYork } from "./weeks";

/** More than all the daily limits together, so nobody meets this one on an ordinary day. */
export const TRIES_A_DAY = 150;

export async function outOfTries(db: Pick<Prisma.TransactionClient, "aiTries">, userId: string, now: Date): Promise<boolean> {
  return (await db.aiTries.count({ where: { userId, day: startOfDayInNewYork(now), tries: { gte: TRIES_A_DAY } } })) > 0;
}

/** Takes one before Haiku is asked, and says if there was one. Call it after `lockFellow`, so two at once can't take the last. */
export async function takeTry(tx: Pick<Prisma.TransactionClient, "aiTries">, userId: string, now: Date): Promise<boolean> {
  if (await outOfTries(tx, userId, now)) return false;
  const day = startOfDayInNewYork(now);
  const { count } = await tx.aiTries.updateMany({ where: { userId, day }, data: { tries: { increment: 1 } } });
  // Their row has one day in it. A new day starts it over.
  if (count === 0) await tx.aiTries.upsert({ where: { userId }, create: { userId, day, tries: 1 }, update: { day, tries: 1 } });
  return true;
}
