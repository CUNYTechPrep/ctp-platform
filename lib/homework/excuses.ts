// Asking to be excused from one piece of homework, with a reason. The fellow's
// TA or an instructor says yes or no. The reason can be private, so only those
// two and the fellow read it. Nothing here goes to Claude.

import type { Db } from "../auth/store";
import { canReadSubmission, type HomeworkPlace, type HomeworkViewer } from "./access";
import { openTo } from "./fellow";
import { lockFellow } from "./hints";

type Who = { place: HomeworkPlace; userId: string; itemId: string };

/**
 * Asks, before or after the due date. Asking again after a no puts the new
 * reason in front of the TA. A yes stays a yes.
 */
export async function askToBeExcused(db: Db, { place, userId, itemId }: Who, reason: string, now: Date): Promise<"asked" | "turned-in" | "missing"> {
  return db.$transaction(async (tx) => {
    // Turning in takes the same lock, so a reason can't be left on work that's in.
    await lockFellow(tx, userId);
    const item = await tx.homeworkItem.findFirst({ where: { ...openTo(place, userId), id: itemId }, select: { submissions: { where: { userId }, select: { status: true } } } });
    if (!item) return "missing";
    if (item.submissions[0]?.status === "SUBMITTED") return "turned-in";
    const asked = { reason, status: "ASKED", askedAt: now, decidedById: null, decidedAt: null } as const;
    const { count } = await tx.excuseRequest.updateMany({ where: { itemId, userId, status: { not: "APPROVED" } }, data: asked });
    if (count === 0) await tx.excuseRequest.createMany({ data: [{ itemId, userId, ...asked }], skipDuplicates: true });
    return "asked";
  });
}

/** Takes a request back, and its reason goes with it. */
export async function takeBackExcuse(db: Pick<Db, "excuseRequest">, { userId, itemId }: { userId: string; itemId: string }): Promise<void> {
  await db.excuseRequest.deleteMany({ where: { itemId, userId } });
}

/**
 * What turning the work in does to a request. The reason goes away. An approved
 * excuse stays without it, so the work never counts as late. True when there is one.
 */
export async function settleExcuse(tx: Pick<Db, "excuseRequest">, { userId, itemId }: { userId: string; itemId: string }): Promise<boolean> {
  await tx.excuseRequest.deleteMany({ where: { itemId, userId, status: { not: "APPROVED" } } });
  const { count } = await tx.excuseRequest.updateMany({ where: { itemId, userId }, data: { reason: "" } });
  return count > 0;
}

/**
 * Says yes or no. Whoever may read the work may answer, but not for themselves.
 * `askedAt` is from the request they read. When the fellow asked again since,
 * with another reason, that's "changed" and nothing is answered.
 */
export async function answerExcuse(db: Db, viewer: HomeworkViewer, id: string, { approve, askedAt }: { approve: boolean; askedAt: Date }, now: Date): Promise<"answered" | "changed" | "missing"> {
  const request = await db.excuseRequest.findUnique({
    where: { id },
    select: { userId: true, item: { select: { cohortId: true, sectionId: true } }, user: { select: { status: true, sectionMemberships: { where: { role: "FELLOW" }, select: { section: { select: { id: true, cohortId: true } } } } } } },
  });
  if (!request || request.userId === viewer.userId || request.user.status === "CLOSED") return "missing";
  const { item, user } = request;
  if (!canReadSubmission(viewer, { userId: request.userId, authorClosed: false, cohortId: item.cohortId, sectionId: item.sectionId, authorSections: user.sectionMemberships.map(({ section }) => section) })) return "missing";
  const { count } = await db.excuseRequest.updateMany({ where: { id, askedAt }, data: { status: approve ? "APPROVED" : "DECLINED", decidedById: viewer.userId, decidedAt: now } });
  return count === 1 ? "answered" : "changed";
}
