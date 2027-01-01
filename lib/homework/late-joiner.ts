// Someone who joins in Week 8 has everything from before that past due. Whoever manages the fellow can excuse all of it at once, and take that
// back. It needs no reason from the fellow, and says how many pieces it's about, never which ones.

import { z } from "zod";

import { auditNoteSchema } from "../admin/audit-note";
import { lockManager, managesFellow, managesTeams } from "../admin/managers";
import { fellowPlaces } from "../admin/scope";
import { writeAudit } from "../admin/write-audit";
import type { Db } from "../auth/store";
import { fellowPlace, loadHomeworkViewer, type HomeworkPlace } from "./access";
import { loadWeeks } from "./fellow";
import { isOld } from "./old-work";
import { itemsOf } from "./out";

export const lateJoinerSchema = z.object({
  userId: z.string().min(1).max(64),
  /** The week they joined in, so what's from before it is excused. Null takes back what was excused this way. */
  joined: z.number().int().min(2).max(60).nullable(),
  /** How many the page said it's about. */
  seen: z.number().int().min(1).max(500),
  /** How many of those the page said they had got a no for. */
  refused: z.number().int().min(0).max(500).default(0),
  note: auditNoteSchema,
});
export type LateJoinerChange = z.infer<typeof lateJoinerSchema>;

/** An excuse that nobody asked for has no reason. One that's still there after they turned the work in has none either, so that doesn't count. */
const givenAtOnce = (userId: string, place: Pick<HomeworkPlace, "semesterId" | "track">) => ({ userId, status: "APPROVED" as const, reason: "", item: { semesterId: place.semesterId, track: place.track, submissions: { none: { userId, status: "SUBMITTED" as const } } } });
export const countGivenAtOnce = (db: Pick<Db, "excuseRequest">, userId: string, place: Pick<HomeworkPlace, "semesterId" | "track">) => db.excuseRequest.count({ where: givenAtOnce(userId, place) });

/** What they asked about and got a no for, by slug. */
export const slugsWithANo = async (db: Pick<Db, "excuseRequest">, userId: string, { semesterId, track }: Pick<HomeworkPlace, "semesterId" | "track">): Promise<ReadonlySet<string>> => new Set((await db.excuseRequest.findMany({ where: { userId, status: "DECLINED", item: { semesterId, track } }, select: { item: { select: { slug: true } } } })).map(({ item }) => item.slug));

export type LateJoinerResult = { ok: true; count: number } | { ok: false; status: 404 | 409; message: string };
const NOT_THERE = { ok: false, status: 404, message: "That fellow isn't there, or isn't yours to excuse." } as const;
const CHANGED = { ok: false, status: 409, message: "Their homework changed since you opened the page. It shows the latest now, so look again." } as const;

/** From the staff of the fellow's track, or an instructor. Does it and writes one line to the audit log, or does neither. */
export async function excuseOldWork(db: Db, { actorId, userId, joined, seen, refused = 0, note }: Omit<LateJoinerChange, "refused"> & { refused?: number; actorId: string }, now = new Date()): Promise<LateJoinerResult> {
  if (userId === actorId) return NOT_THERE;
  const person = await db.user.findUnique({ where: { id: userId }, select: { id: true, githubLogin: true } });
  const place = person && fellowPlace(await loadHomeworkViewer(db, person, now));
  if (!place) return NOT_THERE;
  const weeks = joined === null ? [] : (await loadWeeks(db, place, userId, now)).filter(({ week }) => week < joined);
  const old = weeks.flatMap(({ items }) => items.filter(isOld).map(({ slug }) => slug));
  return db.$transaction(async (tx): Promise<LateJoinerResult> => {
    // Turning in and asking wait for the same lock, so nothing they do now gets lost.
    const manager = await lockManager(tx, actorId, [userId], now);
    if (!manager) return NOT_THERE;
    const places = fellowPlaces(now);
    const there = await tx.user.findUnique({ where: { id: userId }, select: { status: true, cohortMemberships: { ...places, select: { ...places.select, cohortId: true } } } });
    if (!there || there.status === "CLOSED" || !managesFellow(manager, there.cohortMemberships, now) || !managesTeams(manager, place)) return NOT_THERE;
    const audit = (action: string, count: number, more = {}) => writeAudit(tx, { actorId, action, targetType: "user", targetId: userId, metadata: { count, sectionId: place.sectionId, ...more }, note });

    // A TA who answers a request locks its row too (excuses.ts). So nobody's answer changes between the count and the write.
    await tx.$queryRaw`SELECT id FROM excuse_requests WHERE "userId" = ${userId} ORDER BY id FOR UPDATE`;
    if (joined === null) {
      const count = await countGivenAtOnce(tx, userId, place);
      if (count === 0 || count !== seen) return CHANGED;
      await tx.excuseRequest.deleteMany({ where: givenAtOnce(userId, place) });
      await audit("excuse.old_work_taken_back", count);
      return { ok: true, count };
    }
    const items = old.length === 0 ? [] : await tx.homeworkItem.findMany({ where: { AND: [itemsOf(place), { slug: { in: old } }, { submissions: { none: { userId, status: "SUBMITTED" } } }, { excuses: { none: { userId, status: "APPROVED" } } }] }, select: { id: true } });
    const itemId = { in: items.map(({ id }) => id) };
    // This also says yes to what someone said no to, so whoever does it has seen how many those are.
    const noes = await tx.excuseRequest.count({ where: { userId, itemId, status: "DECLINED" } });
    if (items.length !== seen || noes !== refused) return CHANGED;
    const given = { status: "APPROVED", decidedById: actorId, decidedAt: now } as const;
    // What they asked about keeps their reason, for the ones who could read it before.
    await tx.excuseRequest.updateMany({ where: { userId, itemId }, data: given });
    await tx.excuseRequest.createMany({ data: items.map(({ id }) => ({ itemId: id, userId, reason: "", askedAt: now, ...given })), skipDuplicates: true });
    await audit("excuse.old_work", items.length, { week: joined, refused: noes });
    return { ok: true, count: items.length };
  });
}
