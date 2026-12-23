// Asking to be excused from one piece of homework, with a reason. The fellow's
// TA or an instructor says yes or no. The reason can be private, so only those
// two and the fellow read it. Nothing here goes to Claude.

import type { Db } from "../auth/store";
import { canReadSubmission, type HomeworkPlace, type HomeworkViewer } from "./access";
import { visibleTo } from "./fellow";

/**
 * One thing at a time for this fellow, until the transaction ends. Asking and
 * turning in both go through here, so a reason can't be left on work that's in.
 */
export async function oneAtATime(tx: Pick<Db, "$executeRaw">, userId: string): Promise<void> {
  await tx.$executeRaw`SELECT 1 FROM "users" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
}

type Who = { place: HomeworkPlace; userId: string; itemId: string };

/**
 * Asks, before or after the due date. Asking again after a no puts the new
 * reason in front of the TA. A yes stays a yes.
 */
export async function askToBeExcused(db: Db, { place, userId, itemId }: Who, reason: string, now: Date): Promise<"asked" | "turned-in" | "missing"> {
  return db.$transaction(async (tx) => {
    await oneAtATime(tx, userId);
    const item = await tx.homeworkItem.findFirst({ where: { ...visibleTo(place), id: itemId }, select: { submissions: { where: { userId }, select: { status: true } } } });
    if (!item) return "missing";
    if (item.submissions[0]?.status === "SUBMITTED") return "turned-in";
    const asked = { reason, status: "ASKED", askedAt: now, decidedById: null, decidedAt: null } as const;
    const { count } = await tx.excuseRequest.updateMany({ where: { itemId, userId, status: { not: "APPROVED" } }, data: asked });
    if (count === 0) await tx.excuseRequest.createMany({ data: [{ itemId, userId, ...asked }], skipDuplicates: true });
    return "asked";
  });
}

/** Takes a request back, and its reason goes with it. Turning the work in does this too. */
export async function takeBackExcuse(db: Pick<Db, "excuseRequest">, { userId, itemId }: { userId: string; itemId: string }): Promise<void> {
  await db.excuseRequest.deleteMany({ where: { itemId, userId } });
}

/**
 * Says yes or no. Whoever may read the work may answer, but not for themselves.
 * `askedAt` is from the request they read. When the fellow asked again since,
 * with another reason, that's "changed" and nothing is answered.
 */
export async function answerExcuse(db: Db, viewer: HomeworkViewer, id: string, { approve, askedAt }: { approve: boolean; askedAt: Date }, now: Date): Promise<"answered" | "changed" | "missing"> {
  const request = await db.excuseRequest.findUnique({
    where: { id },
    select: { userId: true, item: { select: { cohortId: true, sectionId: true } }, user: { select: { sectionMemberships: { where: { role: "FELLOW" }, select: { section: { select: { id: true, cohortId: true } } } } } } },
  });
  if (!request || request.userId === viewer.userId) return "missing";
  const { item, user } = request;
  if (!canReadSubmission(viewer, { userId: request.userId, cohortId: item.cohortId, sectionId: item.sectionId, authorSections: user.sectionMemberships.map(({ section }) => section) })) return "missing";
  const { count } = await db.excuseRequest.updateMany({ where: { id, askedAt }, data: { status: approve ? "APPROVED" : "DECLINED", decidedById: viewer.userId, decidedAt: now } });
  return count === 1 ? "answered" : "changed";
}
