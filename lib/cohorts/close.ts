// Finishes a cohort: its fellows become alumni, and the router keys that came with being a fellow are paused.
// A key that a team owns stays on, because its hosted project uses it (docs/teams.md). So does every key of someone who
// can still have one (keepKeysWithout). Opening the cohort again resumes only the
// keys that finishing it paused, of people who can have one. Its alumni's stay paused.
//
// The keys come first: the router has to say that each one is paused, or nobody becomes an alum. Running it again goes
// on from there. Alumni whose key still works count too, for a cohort that was finished before or opened again.
// Server only. The routes check that it's staff, and this looks again.

import type { z } from "zod";

import type { Prisma } from "../../generated/prisma/client";
import { loadWho, lockFor, NOT_STAFF_NOW, writeRoles } from "../admin/roles";
import { adminsOnly } from "../admin/scope";
import { writeAudit } from "../admin/write-audit";
import type { CodeUse } from "../ai/code-use";
import type { Router } from "../ai/create-router-key";
import { works } from "../ai/key-dates";
import { canHaveKey, type KeyKind } from "../ai/router-keys";
import type { Db } from "../auth/store";
import { lastDayCame } from "../going-on";
import { can, type Who } from "../permissions";
import { hasRole, rolesOf, type Role } from "../roles";
import { closingWords, saysToClose, type finishSchema } from "./cohorts";
import { keepKeysWithout } from "./dropped";
import { pausedInWords, pauseKeys, resumeKeys, workingAmong, type KeyTools } from "./pause-keys";
import { fellowsElsewhere, lockCohort, PEOPLE } from "./service";

type Reads = Db | Prisma.TransactionClient;
type No = { ok: false; status: 403 | 404 | 409 | 502 | 503; message: string };
export type FinishResult = { ok: true; /** Keys that were paused. */ keys: number } | No;

const no = (status: No["status"], message: string): No => ({ ok: false, status, message });
const CHANGED = no(409, "Something changed since you opened this page. It shows the latest now, so look again.");
const NOBODY = "Nobody became an alum.";

type CohortKey = { routerId: string; kind: KeyKind; /** Null for a team's. */ userId: string | null; /** Whose it is, by name: a person or a team. */ owner: string; /** Still a fellow, so it's only paused when they become an alum. */ fellow: boolean; /** Why it stays on, or null. */ stays: "team" | "still" | null };

/** The keys of a cohort's fellows and alumni, and the ones its teams own. Not the ones of someone who was dropped: that paused them already. */
async function keysIn(db: Reads, who: Who, cohortId: string, now: Date): Promise<CohortKey[]> {
  const rows = await (db as Db).routerKey.findMany({
    where: { OR: [{ team: { cohortId } }, { user: { status: { not: "CLOSED" }, cohortMemberships: { some: { cohortId, role: { in: PEOPLE }, droppedAt: null } } } }] },
    orderBy: [{ user: { name: "asc" } }, { createdAt: "asc" }],
    select: { routerId: true, kind: true, team: { select: { name: true } }, user: { select: { id: true, name: true, email: true, role: true, extraRoles: true } } },
  });
  const ids = [...new Set(rows.flatMap(({ user }) => user?.id ?? []))];
  const [keepers, guarded] = await Promise.all([keepKeysWithout(db, ids, cohortId, now), can(who, "staff.manage") ? new Set<string>() : adminsOnly(db, ids, now)]);
  return rows.flatMap(({ routerId, kind, team, user }): CohortKey[] => {
    if (team) return [{ routerId, kind, userId: null, owner: team.name, fellow: false, stays: "team" }];
    return user ? [{ routerId, kind, userId: user.id, owner: user.name.trim() || user.email, fellow: rolesOf(user).includes("FELLOW"), stays: keepers.has(user.id) || guarded.has(user.id) ? "still" : null }] : [];
  });
}

export type ClosingKey = CohortKey & { /** What the router calls it. Its id when the router didn't say. */ name: string };
/** For the page. `keys` has the ones that work now, or all of them when the router didn't say which do. */
export type Closing = { router: CodeUse["state"]; keys: ClosingKey[]; /** Keys that finishing this cohort paused. */ paused: number; /** The ones of these that work again when it's opened again. */ resuming: number };

/** An alum can't have a key by that alone, so theirs stay paused until staff resume them by hand. */
const toResume = (cohortId: string, now: Date) => ({ pausedByCohortId: cohortId, user: canHaveKey(now) });

/** For the page that changes its last day. */
export async function countPaused(db: Db, cohortId: string, now = new Date()): Promise<Pick<Closing, "paused" | "resuming">> {
  const [paused, resuming] = await Promise.all([db.routerKey.count({ where: { pausedByCohortId: cohortId } }), db.routerKey.count({ where: toResume(cohortId, now) })]);
  return { paused, resuming };
}

export async function loadClosing(db: Db, who: Who, cohortId: string, use: CodeUse, now = new Date()): Promise<Closing> {
  const [keys, counts] = await Promise.all([keysIn(db, who, cohortId, now), countPaused(db, cohortId, now)]);
  const known = new Map(use.state === "ok" ? [...use.keys, ...use.models].map((key) => [key.id, key]) : []);
  return { router: use.state, ...counts, keys: keys.filter(({ routerId }) => works(known.get(routerId) ?? {}, now)).map((key) => ({ ...key, name: known.get(key.routerId)?.name || key.routerId })) };
}

type Asked = { actorId: string; now: Date } & z.infer<typeof finishSchema>;

/** Who becomes an alum, or why this can't be done. */
async function look(db: Reads, { actorId, cohortId, userIds, words, now }: Asked): Promise<{ ok: true; who: Who; people: { id: string; role: Role | null; extraRoles: Role[] }[] } | No> {
  const who = await loadWho(db, actorId);
  if (!who || !can(who, "cohorts.manage")) return no(403, NOT_STAFF_NOW);
  const cohort = await db.cohort.findUnique({ where: { id: cohortId }, select: { name: true, endsOn: true } });
  if (!cohort) return no(404, "There's no such cohort.");
  if (!saysToClose(words, cohort.name)) return no(409, `Type "${closingWords(cohort.name)}" first. Reload the page if it says something else.`);
  if (!lastDayCame(cohort, now)) return no(409, "This cohort isn't over yet. Its last day has to come first.");
  const [people, guarded, elsewhere] = await Promise.all([
    db.user.findMany({ where: { id: { in: userIds }, status: { not: "CLOSED" }, ...hasRole("FELLOW"), cohortMemberships: { some: { cohortId, role: "FELLOW", droppedAt: null } } }, select: { id: true, role: true, extraRoles: true } }),
    can(who, "staff.manage") ? new Set<string>() : adminsOnly(db, userIds, now),
    fellowsElsewhere(db, cohortId, userIds, now),
  ]);
  if (people.length !== userIds.length || elsewhere.size > 0) return CHANGED;
  if (guarded.size > 0) return no(403, "Only an Admin can change some of these accounts. Reload the page and try again.");
  return { ok: true, who, people };
}

/** Makes these fellows alumni once the cohort's last day has come, and pauses their keys and the ones its alumni still have. They keep their place and track. */
export async function finishCohort(db: Db, tools: KeyTools, input: Asked, fetcher: typeof fetch = fetch): Promise<FinishResult> {
  const asked = { ...input, userIds: [...new Set(input.userIds)] };
  const { actorId, cohortId, userIds, now } = asked;
  const first = await look(db, asked);
  if (!first.ok) return first;
  const toPause = async (reads: Reads, who: Who) => (await keysIn(reads, who, cohortId, now)).filter((key) => key.stays === null && (!key.fellow || (key.userId !== null && userIds.includes(key.userId)))).map(({ routerId }) => routerId);

  const keys = await toPause(db, first.who);
  const working = await workingAmong(tools, keys, now);
  if (!working.ok) return no(503, `${working.why} ${NOBODY}`);
  // Staff have to have seen each one, so a project's key that no team owns yet doesn't stop unnoticed.
  if (working.keys.some((id) => !asked.keys.includes(id))) return CHANGED;
  if (userIds.length === 0 && working.keys.length === 0) return CHANGED;
  const paused = await pauseKeys(db, tools.router, { actorId, keys: working.keys, pausedBy: { cohortId } }, fetcher);
  const { done } = paused;
  if (!paused.ok) return no(502, `${paused.why} ${NOBODY} ${pausedInWords(done)}`);

  return db.$transaction(
    async (tx): Promise<FinishResult> => {
      // Before the other locks, as in a drop. So no key is linked or given to a team meanwhile.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('router_keys'))::text`;
      await lockFor(tx, ["cohorts.manage"], actorId, userIds);
      await lockCohort(tx, cohortId);
      const last = await look(tx, asked);
      if (!last.ok) return done.length > 0 ? { ...last, message: `${last.message} ${pausedInWords(done)}` } : last;
      if ((await toPause(tx, last.who)).some((id) => !keys.includes(id))) return no(409, `Someone got another key just now. ${NOBODY} Try again. ${pausedInWords(done)}`);
      if (last.people.length > 0) {
        const changes = last.people.map((user) => {
          const from = rolesOf(user);
          return { userId: user.id, from, to: [...new Set(from.map((role): Role => (role === "FELLOW" ? "ALUMNI" : role)))] };
        });
        await writeRoles(tx, { actorId, source: "cohort", changes });
      }
      const people = last.people.length;
      await writeAudit(tx, { actorId, action: people > 0 ? "cohort.finished" : "cohort.keys_paused", targetType: "cohort", targetId: cohortId, metadata: { cohortId, ...(people > 0 ? { people } : {}), keys: done.length } });
      return { ok: true, keys: done.length };
    },
    { timeout: 20_000 },
  );
}

/** After a cohort got a later last day: the keys that finishing it paused work again, for whoever can have one. Nothing to do while it can still be finished. */
export async function resumeAfterReopening(db: Db, router: Router | null, { actorId, cohortId, now }: { actorId: string; cohortId: string; now: Date }, fetcher: typeof fetch = fetch): Promise<{ /** Keys that work again. */ keys: number; stillPaused: number }> {
  const cohort = await db.cohort.findUnique({ where: { id: cohortId }, select: { endsOn: true } });
  if (!cohort || lastDayCame(cohort, now)) return { keys: 0, stillPaused: 0 };
  const rows = await db.routerKey.findMany({ where: toResume(cohortId, now), orderBy: { createdAt: "asc" }, select: { routerId: true } });
  const keys = await resumeKeys(db, router, { actorId, keys: rows.map(({ routerId }) => routerId) }, fetcher);
  return { keys, stillPaused: rows.length - keys };
}
