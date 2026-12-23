// Asking to be excused from one piece of homework, with a reason. The fellow's
// TA or an instructor says yes or no. The reason can be private, so only those
// two and the fellow read it. Nothing here goes to Claude.

import type { Db } from "../auth/store";
import { canReadSubmission, type HomeworkPlace, type HomeworkViewer } from "./access";
import { visibleTo } from "./fellow";

type Who = { place: HomeworkPlace; userId: string; itemId: string };

/**
 * Asks, before or after the due date. Asking again after a no puts the new
 * reason in front of the TA. A yes stays a yes.
 */
export async function askToBeExcused(db: Db, { place, userId, itemId }: Who, reason: string, now: Date): Promise<"asked" | "turned-in" | "missing"> {
  const item = await db.homeworkItem.findFirst({ where: { ...visibleTo(place), id: itemId }, select: { submissions: { where: { userId }, select: { status: true } } } });
  if (!item) return "missing";
  if (item.submissions[0]?.status === "SUBMITTED") return "turned-in";
  const asked = { reason, status: "ASKED", askedAt: now, decidedById: null, decidedAt: null } as const;
  const { count } = await db.excuseRequest.updateMany({ where: { itemId, userId, status: { not: "APPROVED" } }, data: asked });
  if (count === 0) await db.excuseRequest.createMany({ data: [{ itemId, userId, ...asked }], skipDuplicates: true });
  return "asked";
}

/** Takes a request back, and its reason goes with it. Turning the work in does this too. */
export async function takeBackExcuse(db: Pick<Db, "excuseRequest">, { userId, itemId }: { userId: string; itemId: string }): Promise<void> {
  await db.excuseRequest.deleteMany({ where: { itemId, userId } });
}

/** Says yes or no. Whoever may read the work may answer, but not for themselves. False when there's nothing for them to answer. */
export async function answerExcuse(db: Db, viewer: HomeworkViewer, id: string, approve: boolean, now: Date): Promise<boolean> {
  const request = await db.excuseRequest.findUnique({
    where: { id },
    select: { userId: true, item: { select: { cohortId: true, sectionId: true } }, user: { select: { sectionMemberships: { where: { role: "FELLOW" }, select: { section: { select: { id: true, cohortId: true } } } } } } },
  });
  if (!request || request.userId === viewer.userId) return false;
  const { item, user } = request;
  if (!canReadSubmission(viewer, { userId: request.userId, cohortId: item.cohortId, sectionId: item.sectionId, authorSections: user.sectionMemberships.map(({ section }) => section) })) return false;
  const { count } = await db.excuseRequest.updateMany({ where: { id }, data: { status: approve ? "APPROVED" : "DECLINED", decidedById: viewer.userId, decidedAt: now } });
  return count === 1;
}
