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
import type { CodeUse } from "../ai/code-use";
import type { Router } from "../ai/create-router-key";
import { setKeyState } from "../ai/stop-router-key";
import type { Db } from "../auth/store";
import { can } from "../permissions";
import { rolesOf } from "../roles";
import type { dropSchema } from "./cohorts";
import { keepKeysWithout } from "./dropped";
import { writeAudit } from "../admin/write-audit";

type Reads = Db | Prisma.TransactionClient;
type No = { ok: false; status: 403 | 404 | 409 | 502 | 503; message: string };
export type DropResult = { ok: true; /** Keys that were paused, or that work again. */ keys: number; /** Keys the drop paused that are still paused after undoing it. */ stillPaused: number; /** Keys that the drop left as they were, because of what else they are. */ kept?: number } | No;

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
const paused = (keys: readonly string[]) => (keys.length === 0 ? "No key was paused." : `Paused already: ${keys.length === 1 ? "key" : "keys"} ${keys.join(", ")}.`);

export async function dropFellow(db: Db, { router, readUse }: { router: Router | null; /** What the router says now, not a minute ago. */ readUse: () => Promise<CodeUse> }, asked: Asked, fetcher: typeof fetch = fetch): Promise<DropResult> {
  const { actorId, cohortId, userId, now } = asked;
  const first = await refusal(db, asked, true);
  if (first) return first;

  const all = await keysOf(db, userId);
  const keeps = (await keepKeysWithout(db, [userId], cohortId, now)).has(userId);
  const keys = keeps ? [] : all;
  const done: string[] = [];
  if (keys.length > 0) {
    if (!router) return no(503, `They have router keys, and pausing keys isn't set up here yet. ${STILL}`);
    const use = await readUse();
    if (use.state !== "ok") return no(503, `The classroom router didn't say which of their keys work. ${STILL} Try again in a minute.`);
    // One that somebody paused or turned off already stays as it is, also when the drop is undone.
    const stopped = new Set([...use.keys, ...use.models].filter(({ state }) => state).map(({ id }) => id));
    for (const routerId of keys.filter((id) => !stopped.has(id))) {
      const result = await setKeyState(db, router, { actorId, routerId, state: "paused", byDrop: true }, fetcher);
      // The router says 409 for a key that's off for good.
      if (!result.ok && (result.status !== 409 || result.platform || result.over)) {
        const why = result.status === 404 ? `The classroom router doesn't have key ${routerId}. If it was deleted there, take it off them on the Keys page, under Tokens. Then try again.` : `The classroom router didn't confirm that key ${routerId} is paused. Try again in a minute.`;
        return no(502, `${why} ${STILL} ${paused(done)}`);
      }
      if (result.ok) done.push(routerId);
    }
  }

  return db.$transaction(async (tx): Promise<DropResult> => {
    // Before the locks on staff access and the accounts, as when an account is removed. So no key is linked meanwhile.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('router_keys'))::text`;
    await lockFor(tx, ["cohorts.manage"], actorId, [userId]);
    const last = await refusal(tx, asked, true);
    if (last) return done.length > 0 ? { ...last, message: `${last.message} ${paused(done)}` } : last;
    const more = (await keepKeysWithout(tx, [userId], cohortId, now)).has(userId) ? [] : (await keysOf(tx, userId)).filter((id) => !keys.includes(id));
    if (more.length > 0) return no(409, `They got another key just now. ${STILL} Try again. ${paused(done)}`);
    await tx.cohortMembership.update({ where: { userId_cohortId: { userId, cohortId } }, data: { droppedAt: now, droppedById: actorId } });
    await writeAudit(tx, { actorId, action: "cohort.dropped", targetType: "user", targetId: userId, metadata: { cohortId, keys: done.length } });
    return { ok: true, keys: done.length, stillPaused: 0, ...(keeps && all.length > 0 ? { kept: all.length } : {}) };
  });
}

export async function undoDrop(db: Db, router: Router | null, asked: Asked, fetcher: typeof fetch = fetch): Promise<DropResult> {
  const { actorId, cohortId, userId } = asked;
  const result = await db.$transaction(async (tx): Promise<No | null> => {
    await lockFor(tx, ["cohorts.manage"], actorId, [userId]);
    const last = await refusal(tx, asked, false);
    if (last) return last;
    await tx.cohortMembership.update({ where: { userId_cohortId: { userId, cohortId } }, data: { droppedAt: null, droppedById: null } });
    await writeAudit(tx, { actorId, action: "cohort.drop_undone", targetType: "user", targetId: userId, metadata: { cohortId } });
    return null;
  });
  if (result) return result;
  const rows = await db.routerKey.findMany({ where: { userId, pausedByDrop: true }, orderBy: { createdAt: "asc" }, select: { routerId: true } });
  let keys = 0;
  // A key that doesn't fit anymore, or without a clear answer, stays paused. Staff can resume it on the Keys page.
  for (const { routerId } of rows) if ((await setKeyState(db, router, { actorId, routerId, state: "active" }, fetcher)).ok) keys += 1;
  return { ok: true, keys, stillPaused: rows.length - keys };
}
