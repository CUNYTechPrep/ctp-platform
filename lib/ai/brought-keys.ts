// A fellow's key for the backend that an EPL partner brought (docs/ai.md). Who gets one: a fellow who's on a team that the
// partner is linked to. It's apart from their other keys, with only that partner's models, and it's turned off when they leave
// the team. Server only. The key itself goes to them once, like any other.

import { z } from "zod";

import type { Db, Tx } from "../auth/store";
import { isPartner } from "../cohorts/partners";
import { goingOn, isoDay } from "../going-on";
import { logError } from "../observability/log";
import { recordBackendOf } from "./backend-keys";
import { BROUGHT, fromSomewhere, isBroughtModel, shortSchema } from "./brought";
import { readBrought, type Brought, type BroughtBackend } from "./brought-backends";
import type { CodeUse } from "./code-use";
import { createRouterKey, notNow, type Router } from "./create-router-key";
import { dayInNewYork, lastDay, nextMiddleOfMay, works } from "./key-dates";
import { KEY_NAME_MAX } from "./key-owner";
import type { OwnKeyResult } from "./own-keys";
import { onTeam, refusalFor, type Refusal } from "./router-keys";
import { setKeyState } from "./stop-router-key";

type Reads = Db | Tx;
const no = <Status extends 403 | 404 | 409 | 503>(status: Status, message: string) => ({ ok: false, status, message }) as const;
/** Every new key starts at zero, so with more of them in a month someone could go past the limit of one key. */
const MOST_A_MONTH = 3;
const monthStart = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

/** The partners whose project this fellow works on now, with the teams that say so. */
export type PartnerProject = { partnerId: string; partner: string; teams: string[]; /** The last day of a new key, like 2027-05-15. */ lastDay: string };
export async function projectsOf(db: Reads, userId: string, now: Date): Promise<PartnerProject[]> {
  if (await refusalFor(db, userId)) return [];
  const today = dayInNewYork(now);
  const rows = await db.teamPartner.findMany({
    where: { place: { user: isPartner(), cohort: goingOn(now) }, team: { ...onTeam(userId), semester: { OR: [{ endsOn: null }, { endsOn: { gte: new Date(`${today}T00:00:00Z`) } }] } } },
    orderBy: { team: { name: "asc" } },
    select: { userId: true, place: { select: { user: { select: { name: true } } } }, team: { select: { name: true, semester: { select: { endsOn: true } } } } },
  });
  const projects = new Map<string, PartnerProject>();
  for (const { userId: partnerId, place, team } of rows) {
    const [may, ends] = [nextMiddleOfMay(now), team.semester.endsOn && isoDay(team.semester.endsOn)];
    const day = ends && ends < may ? ends : may;
    const one = projects.get(partnerId) ?? { partnerId, partner: place.user.name.trim() || "An EPL partner", teams: [], lastDay: day };
    projects.set(partnerId, { ...one, teams: [...one.teams, team.name], lastDay: day > one.lastDay ? day : one.lastDay });
  }
  return [...projects.values()];
}

/** What a fellow sees of a partner's backend, before and after they have a key for it. */
export type FellowBackend = { short: string; name: string; partner: string; teams: string[]; models: string[]; lastDay: string; /** Why they can't make a key for it now, or null. */ whyNot: string | null };

const HAS_ONE = "You have a key for this backend. If you lost it, turn it off and make a new one.";
const TOO_MANY = `You made ${MOST_A_MONTH} keys for this backend this month, and there can't be more. Wait until the 1st, or ask staff.`;
const NO_ANSWER = "The classroom router isn't answering, so you can't make a key right now. Try again in a minute.";
const NOT_SET_UP = "Making keys for a partner's backend isn't set up yet.";
const NOT_YOURS = no(404, "You can't make a key for that backend. Your team has to be linked to the partner, and the partner has to pick models first.");

const rowsOf = (db: Reads, userId: string, backend: string) => db.backendKey.findMany({ where: { userId, backend }, select: { routerId: true, addedAt: true, removedAt: true } });
/** A key that isn't in the router's list yet counts as one that works, and so does a paused one. */
function whyNoMore(rows: Awaited<ReturnType<typeof rowsOf>>, use: CodeUse, now: Date): string | null {
  if (use.state !== "ok") return rows.length === 0 && use.state === "unavailable" ? null : NO_ANSWER;
  const known = new Map([...use.keys, ...use.models].map((key) => [key.id, key]));
  if (rows.some(({ routerId, removedAt }) => { const key = known.get(routerId); return removedAt === null && (!key || key.state === "paused" || works(key, now)); })) return HAS_ONE;
  return rows.filter(({ addedAt }) => addedAt >= monthStart(now)).length >= MOST_A_MONTH ? TOO_MANY : null;
}

const readyFor = (brought: Brought, projects: readonly PartnerProject[]) =>
  brought.state !== "ok" ? [] : brought.backends.flatMap((backend) => {
    const project = backend.ownerKind === "partner" && backend.status === "ready" ? projects.find(({ partnerId }) => partnerId === backend.owner) : undefined;
    return project ? [{ backend, project }] : [];
  });

/** The backends this fellow can use, for their page about keys. The router is only asked when a team of theirs is linked to a partner. */
export async function loadFellowBackends(db: Db, userId: string, { readAll, readUse, canMake }: { readAll: () => Promise<Brought>; readUse: () => Promise<CodeUse>; canMake: boolean }, now = new Date()): Promise<FellowBackend[]> {
  const projects = await projectsOf(db, userId, now);
  if (projects.length === 0) return [];
  const ready = readyFor(await readAll(), projects);
  if (ready.length === 0) return [];
  const use = await readUse();
  const shown: FellowBackend[] = [];
  for (const { backend, project } of ready) shown.push({ short: backend.short, name: backend.name, partner: project.partner, teams: project.teams, models: backend.offers.map(({ scope }) => scope), lastDay: lastDay(new Date(`${project.lastDay}T17:00:00Z`).toISOString()), whyNot: canMake ? whyNoMore(await rowsOf(db, userId, backend.id), use, now) : NOT_SET_UP });
  return shown;
}

export const newPartnerKeySchema = z.strictObject({
  backend: shortSchema,
  name: z.string().trim().min(1, "Give the key a name.").max(KEY_NAME_MAX, `A name has at most ${KEY_NAME_MAX} characters.`).regex(/^(?!sk-)[^\p{Cc}]*$/u, "That looks like a key. Give it a name instead."),
  models: z.array(z.string().refine(isBroughtModel)).min(1).max(50).refine((models) => new Set(models).size === models.length),
});

type Tools = { /** The router's token that makes keys for these backends, and no others. */ maker: Router | null; stopper: Router | null; /** Asked fresh: what the partner offers now. */ readAll: () => Promise<Brought>; readUse: () => Promise<CodeUse> };
/** Makes a key for this fellow, with some of the models that the partner offers. */
export async function createPartnerKey(db: Db, { maker, stopper, readAll, readUse }: Tools, { userId, backend: short, name, models }: { userId: string } & z.infer<typeof newPartnerKeySchema>, fetcher: typeof fetch = fetch, now = new Date()): Promise<OwnKeyResult> {
  if (!maker || !stopper) return no(503, NOT_SET_UP);
  const projects = await projectsOf(db, userId, now);
  if (projects.length === 0) return NOT_YOURS;
  const [all, use] = await Promise.all([readAll(), readUse()]);
  if (all.state === "off") return no(503, NOT_SET_UP);
  if (all.state !== "ok" || use.state !== "ok") return no(503, NO_ANSWER);
  const ready = readyFor(all, projects).find(({ backend }) => backend.short === short);
  if (!ready) return NOT_YOURS;
  const { backend, project } = ready;
  if (!models.every((scope) => scope.startsWith(`${short}/`) && backend.offers.some((offer) => offer.scope === scope))) return no(409, "The partner changed the models just now. Reload the page and pick again.");
  const why = whyNoMore(await rowsOf(db, userId, backend.id), use, now);
  if (why) return no(409, why);
  const seen = (await db.routerKey.findMany({ where: { userId }, select: { routerId: true } })).map(({ routerId }) => routerId);
  const still = async (tx: Tx): Promise<Refusal | null> => ((await projectsOf(tx, userId, now)).some(({ partnerId }) => partnerId === backend.owner) ? null : NOT_YOURS);
  const made = await createRouterKey(
    db,
    maker,
    {
      actorId: userId,
      userId,
      models,
      lastDay: project.lastDay,
      first: async (tx) => {
        const why = (await still(tx)) ?? (await notNow(tx, { userId }, seen, now));
        if (why) return why;
        // Another request can have made one since we looked, or made and lost one.
        const full = whyNoMore(await rowsOf(tx, userId, backend.id), use, now);
        return full ? no(409, full) : null;
      },
      own: {
        name,
        last: still,
        // Without this we wouldn't know that it has to stop when they leave the team, so then nobody gets the key.
        backend: backend.id,
        // It asks once more whether they still may.
        finish: async () => null,
      },
    },
    fetcher,
    stopper,
  );
  if (made.ok) return { ok: true, key: made.key, name, expires: made.expires };
  return made.status === 502 || made.over ? no(503, "The classroom router didn't give us a key. Try again in a few minutes, and ask staff if it goes on.") : made;
}

export type LostKey = { routerId: string; backend: string; userId: string | null };
/** Keys for a partner's backend whose fellow isn't on a team of that partner anymore, or whose backend is gone. */
export async function lostKeys(db: Db, backends: readonly Pick<BroughtBackend, "id" | "owner" | "status">[], now = new Date()): Promise<LostKey[]> {
  const rows = await db.backendKey.findMany({ where: { backend: { startsWith: BROUGHT }, removedAt: null }, orderBy: { addedAt: "asc" }, select: { routerId: true, backend: true, userId: true } });
  if (rows.length === 0) return [];
  // A drop or a finished cohort paused these, and undoing that resumes them. They don't work until then.
  const paused = await db.routerKey.findMany({ where: { routerId: { in: rows.map(({ routerId }) => routerId) }, OR: [{ pausedByDrop: true }, { pausedByCohortId: { not: null } }] }, select: { routerId: true } });
  const partners = new Map<string, string[]>();
  for (const { userId } of rows) if (userId && !partners.has(userId)) partners.set(userId, (await projectsOf(db, userId, now)).map(({ partnerId }) => partnerId));
  return rows.filter(({ routerId, backend, userId }) => {
    if (paused.some((key) => key.routerId === routerId)) return false;
    const one = backends.find(({ id }) => id === backend);
    return !one || one.status === "deleted" || one.status === "deleting" || !userId || !partners.get(userId)!.includes(one.owner);
  });
}

/** Someone waits for the page meanwhile. The staff page has a button for what's left. */
const MOST_MS = 8_000;
/** Turns those off for good. How many are left, or null when the router didn't answer. */
export async function stopLostKeys(db: Db, { reader, stopper, mostMs = MOST_MS }: { /** With the token of staff. */ reader: Router | null; stopper: Router | null; /** After this it starts no other one. */ mostMs?: number }, actorId: string, fetcher: typeof fetch = fetch, now = new Date()): Promise<{ stopped: number; left: number } | null> {
  // Most of the time there are none, and then the router isn't asked.
  if ((await db.backendKey.count({ where: { backend: { startsWith: BROUGHT }, removedAt: null } })) === 0) return { stopped: 0, left: 0 };
  const all = await readBrought(reader, null, fetcher);
  if (all.state !== "ok") return null;
  const lost = fromSomewhere(await lostKeys(db, all.backends, now));
  let [stopped, left] = [0, 0];
  // Only the stopping counts, so a long list to look through still gets to it.
  const until = Date.now() + mostMs;
  for (const { routerId } of lost) {
    if (Date.now() >= until) {
      left++;
      continue;
    }
    const result = await setKeyState(db, stopper, { actorId, routerId, state: "off" }, fetcher);
    if (result.ok) stopped++;
    // The router doesn't have it anymore, so there's nothing left to stop.
    else if (result.status === 404) await recordBackendOf(db, routerId, null);
    else left++;
  }
  if (left > 0) logError("router.partner_keys.not_stopped");
  return { stopped, left };
}
