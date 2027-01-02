// Asking to be excused from one piece of homework, with a reason. The fellow's
// TA or an instructor says yes or no. The reason can be private, so only those
// two and the fellow read it. Nothing here goes to Claude.

import type { Db } from "../auth/store";
import { canAnswerFor, type HomeworkPlace, type HomeworkViewer } from "./access";
import { openTo } from "./fellow";
import { loadOut } from "./out";
import { lockFellow } from "./hints";
import { datesIn, dueOf } from "./weeks";
import { whatCountsFor } from "./on-teams";
import { writeAudit } from "../admin/write-audit";

type Who = { place: HomeworkPlace; userId: string; itemId: string };

/**
 * Asks, before or after the due date. Asking again after a no puts the new
 * reason in front of the TA. A yes stays a yes. There's nothing to ask about what's optional for them.
 */
export async function askToBeExcused(db: Db, { place, userId, itemId }: Who, reason: string, now: Date): Promise<"asked" | "turned-in" | "missing" | "optional"> {
  return db.$transaction(async (tx) => {
    // Turning in takes the same lock, so a reason can't be left on work that's in.
    await lockFellow(tx, userId);
    // The account can be removed by the time it has the lock, and its reasons with it.
    if ((await tx.user.count({ where: { id: userId, status: { not: "CLOSED" } } })) === 0) return "missing";
    const out = await loadOut(tx, place, now, { id: itemId });
    const item = await tx.homeworkItem.findFirst({ where: { AND: [openTo(place, userId, out), { id: itemId }] }, select: { week: true, quiz: true, interviewPrep: true, tour: true, ...datesIn(place.sectionId), submissions: { where: { userId }, select: { status: true } } } });
    if (!item) return "missing";
    if (item.submissions[0]?.status === "SUBMITTED") return "turned-in";
    if (item.interviewPrep || item.tour === "TEAM") {
      const classes = await tx.classSession.findMany({ where: { sectionId: place.sectionId }, select: { week: true, startsAt: true } });
      if ((await whatCountsFor(tx, place, userId, { ...item, due: dueOf(item, classes), classes })).optional) return "optional";
    }
    const asked = { reason, status: "ASKED", askedAt: now, decidedById: null, decidedAt: null } as const;
    const { count } = await tx.excuseRequest.updateMany({ where: { itemId, userId, status: { not: "APPROVED" } }, data: asked });
    if (count === 0) await tx.excuseRequest.createMany({ data: [{ itemId, userId, ...asked }], skipDuplicates: true });
    return "asked";
  });
}

/** Takes back a request that still waits, and its reason goes with it. An answered one stays, also when an old page asks. */
export async function takeBackExcuse(db: Pick<Db, "excuseRequest">, { userId, itemId }: { userId: string; itemId: string }): Promise<"taken-back" | "approved" | "declined"> {
  const { count } = await db.excuseRequest.deleteMany({ where: { itemId, userId, status: "ASKED" } });
  const left = count > 0 ? null : await db.excuseRequest.findFirst({ where: { itemId, userId }, select: { status: true } });
  if (left?.status === "APPROVED") return "approved";
  return left?.status === "DECLINED" ? "declined" : "taken-back";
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
 * Says yes or no. A TA answers in their own section and an instructor in all of them, but not for themselves.
 * `askedAt` is from the request they read. When the fellow asked again since,
 * with another reason, that's "changed" and nothing is answered.
 */
export async function answerExcuse(db: Db, viewer: HomeworkViewer, id: string, { approve, askedAt }: { approve: boolean; askedAt: Date }, now: Date): Promise<"answered" | "changed" | "missing"> {
  const request = await db.excuseRequest.findUnique({
    where: { id },
    select: { userId: true, itemId: true, item: { select: { semesterId: true, track: true, sectionId: true } }, user: { select: { status: true, sectionMemberships: { where: { role: "FELLOW" }, select: { section: { select: { id: true, semesterId: true, track: true } } } } } } },
  });
  if (!request || request.userId === viewer.userId || request.user.status === "CLOSED") return "missing";
  const { item, user } = request;
  if (!canAnswerFor(viewer, { ...item, userId: request.userId, authorClosed: false, authorSections: user.sectionMemberships.map(({ section }) => section) })) return "missing";
  return db.$transaction(async (tx) => {
    // The record and who decided need both accounts, and whoever excuses all of someone's old work has locked them before the requests
    // (late-joiner.ts). In the same order here, so the two never wait for each other.
    const accounts = await tx.$queryRaw<{ status: string }[]>`SELECT status::text AS status FROM users WHERE id = ANY(${[viewer.userId, request.userId]}) ORDER BY id FOR SHARE`;
    if (accounts.some(({ status }) => status === "CLOSED")) return "missing";
    // Two people can answer at once. The second waits here, and then its record says what the first did.
    await tx.$queryRaw`SELECT id FROM excuse_requests WHERE id = ${id} FOR UPDATE`;
    const before = await tx.excuseRequest.findUnique({ where: { id }, select: { status: true } });
    const status = approve ? "APPROVED" : "DECLINED";
    const { count } = await tx.excuseRequest.updateMany({ where: { id, askedAt }, data: { status, decidedById: viewer.userId, decidedAt: now } });
    if (!before || count !== 1) return "changed";
    // Never the reason: it can be private, and it goes away when the work is turned in.
    await writeAudit(tx, { actorId: viewer.userId, action: approve ? "excuse.approved" : "excuse.declined", targetType: "user", targetId: request.userId, metadata: { itemId: request.itemId, from: before.status, to: status } });
    return "answered";
  });
}
