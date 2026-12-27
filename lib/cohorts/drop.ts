// Drops a fellow from a cohort, and undoes it. What a drop takes away is in dropped.ts, and it's read from the
// drop itself, so there's nothing else to change here than their router keys.
//
// The keys come first: the router has to say that each one is paused, or nobody is dropped. Undoing it goes the
// other way around, and resumes only the keys that the drop paused.
// Server only. The route checks that it's staff, and this looks again.

import type { z } from "zod";

import type { Prisma } from "../../generated/prisma/client";
import { keysOf } from "../admin/leaving";
import { loadWho, lockFor, NOT_STAFF_NOW } from "../admin/roles";
import { adminsOnly, ONLY_ADMINS } from "../admin/scope";
import type { Router } from "../ai/create-router-key";
import type { Db } from "../auth/store";
import { can } from "../permissions";
import { rolesOf } from "../roles";
import type { dropSchema } from "./cohorts";
import { keepKeysWithout } from "./dropped";
import { pausedInWords, pauseKeys, resumeKeys, workingAmong, type KeyTools } from "./pause-keys";
import { writeAudit } from "../admin/write-audit";

type Reads = Db | Prisma.TransactionClient;
type No = { ok: false; status: 403 | 404 | 409 | 502 | 503; message: string };
export type DropResult = { ok: true; /** Keys that were paused, or that work again. */ keys: number; /** Keys the drop paused that are still paused after undoing it. */ stillPaused: number; /** Keys that stay as they were, because of what else they are. */ kept?: number } | No;

const no = (status: No["status"], message: string): No => ({ ok: false, status, message });
const CHANGED = no(409, "Something changed since you opened this page. It shows the latest now, so look again.");

type Asked = { actorId: string; now: Date } & Omit<z.infer<typeof dropSchema>, "drop">;

/** Why this can't be done, or null. */
async function refusal(db: Reads, { actorId, cohortId, userId, now }: Asked, drop: boolean): Promise<No | null> {
  const who = await loadWho(db, actorId);
  if (!who || !can(who, "cohorts.manage")) return no(403, NOT_STAFF_NOW);
  const place = await db.cohortMembership.findUnique({ where: { userId_cohortId: { userId, cohortId } }, select: { role: true, droppedAt: true, user: { select: { status: true, role: true, extraRoles: true } } } });
  if (!place || place.user.status === "CLOSED") return no(404, "They aren't in this cohort.");
  if (!can(who, "staff.manage") && (await adminsOnly(db, [userId], now)).has(userId)) return no(403, ONLY_ADMINS);
  if ((place.droppedAt === null) !== drop) return CHANGED;
  return drop && (place.role !== "FELLOW" || !rolesOf(place.user).includes("FELLOW")) ? no(409, "Only a fellow can be dropped.") : null;
}

const STILL = "They're still in the cohort.";

export async function dropFellow(db: Db, { router, readUse }: KeyTools, asked: Asked, fetcher: typeof fetch = fetch): Promise<DropResult> {
  const { actorId, cohortId, userId, now, note } = asked;
  const first = await refusal(db, asked, true);
  if (first) return first;

  const kept = (await keepKeysWithout(db, [userId], cohortId, now)).has(userId);
  const keys = await keysOf(db, userId);
  const working = await workingAmong({ router, readUse }, kept ? [] : keys, now);
  if (!working.ok) return no(503, `${working.why} ${STILL}`);
  const paused = await pauseKeys(db, router, { actorId, keys: working.keys, pausedBy: "drop" }, fetcher);
  const { done } = paused;
  if (!paused.ok) return no(502, `${paused.why} ${STILL} ${pausedInWords(done)}`);

  return db.$transaction(async (tx): Promise<DropResult> => {
    // Before the locks on staff access and the accounts, as when an account is removed. So no key is linked meanwhile.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('router_keys'))::text`;
    await lockFor(tx, ["cohorts.manage"], actorId, [userId]);
    const last = await refusal(tx, asked, true);
    if (last) return done.length > 0 ? { ...last, message: `${last.message} ${pausedInWords(done)}` } : last;
    const more = (await keepKeysWithout(tx, [userId], cohortId, now)).has(userId) ? [] : (await keysOf(tx, userId)).filter((id) => kept || !keys.includes(id));
    if (more.length > 0) return no(409, `They got another key just now. ${STILL} Try again. ${pausedInWords(done)}`);
    await tx.cohortMembership.update({ where: { userId_cohortId: { userId, cohortId } }, data: { droppedAt: now, droppedById: actorId } });
    await writeAudit(tx, { actorId, action: "cohort.dropped", targetType: "user", targetId: userId, metadata: { cohortId, keys: done.length }, note });
    return { ok: true, keys: done.length, stillPaused: 0, ...(kept && keys.length > 0 ? { kept: keys.length } : {}) };
  });
}

export async function undoDrop(db: Db, router: Router | null, asked: Asked, fetcher: typeof fetch = fetch): Promise<DropResult> {
  const { actorId, cohortId, userId, note } = asked;
  const result = await db.$transaction(async (tx): Promise<No | null> => {
    await lockFor(tx, ["cohorts.manage"], actorId, [userId]);
    const last = await refusal(tx, asked, false);
    if (last) return last;
    await tx.cohortMembership.update({ where: { userId_cohortId: { userId, cohortId } }, data: { droppedAt: null, droppedById: null } });
    await writeAudit(tx, { actorId, action: "cohort.drop_undone", targetType: "user", targetId: userId, metadata: { cohortId }, note });
    return null;
  });
  if (result) return result;
  const rows = await db.routerKey.findMany({ where: { userId, pausedByDrop: true }, orderBy: { createdAt: "asc" }, select: { routerId: true } });
  // A key that doesn't fit anymore, or without a clear answer, stays paused. Staff can resume it on the Keys page.
  const keys = await resumeKeys(db, router, { actorId, keys: rows.map(({ routerId }) => routerId) }, fetcher);
  return { ok: true, keys, stillPaused: rows.length - keys };
}
