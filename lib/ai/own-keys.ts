// The router keys that people make themselves: their own, and the ones of the teams they're on (docs/ai.md). Everything here
// is only about whoever is signed in. The pages and routes pass their id from the session.
// Server only. The key itself goes to them once, in the answer to the request that made it, and nowhere else.

import { z } from "zod";

import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { SEMESTER_NAME, semesterName } from "../semesters";
import { keysOnPartners } from "./backend-keys";
import { limitsOf, type CodeUse, type ModelKey } from "./code-use";
import { createRouterKey, SHARING_UNKNOWN, sharesWithFor, type Router } from "./create-router-key";
import { lastDay, nextMiddleOfMay, stopped, works } from "./key-dates";
import { KEY_NAME_MAX, MOST_KEYS, type KeyEnvironment } from "./key-owner";
import type { KeyPart } from "./limit-names";
import type { Refused } from "./router-change";
import { KEY_KINDS, onTeam, refusalFor, teamKeySchema, type KeyKind, type Refusal } from "./router-keys";
import type { KeyUse30 } from "./router-usage";
import { setKeyState } from "./stop-router-key";

type Reads = Db | Prisma.TransactionClient;
/** One person or one team. */
type Owner = { userId: string } | { teamId: string };

/** The router makes only so many keys a day for everyone together, so one person can't use them up. */
const MOST_A_DAY = 10;
const DAY = 24 * 60 * 60 * 1000;
/** Longer than the router and we take to make a key. Without an answer by then there's none to wait for. */
const STILL_MAKING = 60_000;

export const newOwnKeySchema = z
  .strictObject({
    name: z.string().trim().min(1, "Give the key a name.").max(KEY_NAME_MAX, `A name has at most ${KEY_NAME_MAX} characters.`).regex(/^(?!sk-)[^\p{Cc}]*$/u, "That looks like a key. Give it a name instead."),
    kind: z.enum(KEY_KINDS),
    team: teamKeySchema.optional(),
  })
  .refine(({ kind, team }) => !team || kind === "MODELS", "A team's key is for the models.");
export const turnOffSchema = z.strictObject({ id: z.uuid() });

const no = <Status extends 404 | 409 | 503>(status: Status, message: string) => ({ ok: false, status, message }) as const;
const NOT_ON_TEAM = no(404, "You're not on that team.");
const NO_ANSWER = "The classroom router isn't answering, so you can't make a key right now. Try again in a minute.";
export const NOT_SET_UP = "Making keys isn't set up here yet.";
const MOST = `That's ${MOST_KEYS} working keys, and there can't be more. Turn off one that nobody uses first.`;

/** Why this person can't get a key for themselves or for that team, or null. */
async function mayMake(db: Reads, userId: string, teamId: string | null): Promise<Refusal | null> {
  const refusal = await refusalFor(db, userId);
  if (refusal) return refusal.status === 409 ? { ...refusal, message: teamId ? "Only fellows who are in a cohort now can make a key for their team. Ask staff." : "You can't make a key right now. Ask staff if you think you should." } : refusal;
  return teamId === null || (await db.team.findFirst({ where: { id: teamId, ...onTeam(userId) }, select: { id: true } })) ? null : NOT_ON_TEAM;
}

type Row = { routerId: string };
/**
 * Why there can't be one more key, by what the router says about the ones they have. Null when there can.
 * A key that isn't in its list yet counts as a working one.
 */
export function whyNoMore(rows: readonly Row[], use: CodeUse, now: Date): string | null {
  if (rows.length === 0) return null;
  if (use.state !== "ok") return use.state === "off" ? NOT_SET_UP : NO_ANSWER;
  const known = new Map([...use.keys, ...use.models].map((key) => [key.id, key]));
  // Staff pause a key when something is wrong, and a new one would go around that.
  if (rows.some(({ routerId }) => known.get(routerId)?.state === "paused")) return "A key here is paused, so there can't be a new one. Ask staff about it.";
  // An older router would give the new key limits of its own.
  if (!use.sharing) return "For now there can be one key. Ask staff when you need another one.";
  return rows.filter(({ routerId }) => works(known.get(routerId) ?? {}, now)).length >= MOST_KEYS ? MOST : null;
}

const ofOwner = (owner: Owner) => ("teamId" in owner ? { targetType: "team", targetId: owner.teamId } : { targetType: "user", targetId: owner.userId });

/** What has to hold when the request is written down. Two requests at once wait for each other here, so together they can't get more than there can be. */
async function oneMore(tx: Prisma.TransactionClient, { actorId, owner, seen, now }: { actorId: string; owner: Owner; /** The keys that whyNoMore() looked at. */ seen: readonly string[]; now: Date }): Promise<Refusal | null> {
  const refusal = await mayMake(tx, actorId, "teamId" in owner ? owner.teamId : null);
  if (refusal) return refusal;
  const rows = await tx.routerKey.findMany({ where: owner, select: { routerId: true } });
  if (rows.length !== seen.length || rows.some(({ routerId }) => !seen.includes(routerId))) return no(409, "Somebody changed these keys just now. Reload the page and look again.");
  const today = { action: "router_key.create_asked", createdAt: { gt: new Date(now.getTime() - DAY) } };
  const asks = await tx.auditLog.findMany({ where: { ...today, OR: [{ actorId, metadata: { path: ["own"], equals: true } }, ofOwner(owner)] }, select: { id: true, actorId: true, targetId: true, createdAt: true } });
  if (asks.length === 0) return null;
  const answers = await tx.auditLog.findMany({ where: { action: { in: ["router_key.created", "router_key.create_refused"] }, OR: asks.map(({ id }) => ({ metadata: { path: ["asked"], equals: id } })) }, select: { action: true, metadata: true } });
  const answerTo = (id: string) => answers.map(({ action, metadata }) => ({ action, ...(metadata as { asked?: string; routerId?: string }) })).find(({ asked }) => asked === id);
  const mine = ofOwner(owner).targetId;
  const making = asks.some(({ id, targetId, createdAt }) => {
    const answer = answerTo(id);
    return targetId === mine && now.getTime() - createdAt.getTime() < STILL_MAKING && !(answer && (answer.action === "router_key.create_refused" || rows.some(({ routerId }) => routerId === answer.routerId)));
  });
  if (making) return no(409, "Another key is being made right now. Try again in a minute.");
  return asks.filter((ask) => ask.actorId === actorId && answerTo(ask.id)?.action !== "router_key.create_refused").length >= MOST_A_DAY ? no(409, `You made ${MOST_A_DAY} keys in a day. Try again tomorrow, or ask staff.`) : null;
}

export type OwnKeyResult = { ok: true; key: string; name: string; expires: string | null } | Refused;
/** Null means that it isn't set up. `use` is asked fresh, because a minute can matter here. */
export type Routers = { maker: Router | null; stopper: Router | null; readUse: () => Promise<CodeUse> };

/** Makes a key for this person or for a team they're on. It spends the same limits as the ones they have. */
export async function createOwnKey(db: Db, { maker, stopper, readUse }: Routers, { userId, name, kind, team }: { userId: string } & z.infer<typeof newOwnKeySchema>, fetcher: typeof fetch = fetch, now = new Date()): Promise<OwnKeyResult> {
  const refusal = await mayMake(db, userId, team?.id ?? null);
  if (refusal) return refusal;
  // Without the second one, a key that goes wrong couldn't be turned off again.
  if (!maker || !stopper) return no(503, NOT_SET_UP);
  const owner: Owner = team ? { teamId: team.id } : { userId };
  const [rows, use] = await Promise.all([db.routerKey.findMany({ where: owner, select: { routerId: true } }), readUse()]);
  const why = whyNoMore(rows, use, now);
  if (why) return no(use.state === "ok" ? 409 : 503, why);
  const sharesWith = await sharesWithFor(db, owner, use);
  if (sharesWith === "unknown") return SHARING_UNKNOWN;
  const seen = rows.map(({ routerId }) => routerId);
  const own = { name, first: (tx: Prisma.TransactionClient) => oneMore(tx, { actorId: userId, owner, seen, now }), last: (tx: Prisma.TransactionClient) => mayMake(tx, userId, team?.id ?? null) };
  const made = await createRouterKey(db, maker, { actorId: userId, kind, sharesWith, own, ...(team ? { userId: null, team, lastDay: null } : { userId, lastDay: nextMiddleOfMay(now) }) }, fetcher, stopper);
  if (made.ok) return { ok: true, key: made.key, name, expires: made.expires };
  // What the router said is for staff: the amounts, and which backend is full.
  if (made.over) return no(409, "There's no room for one more key right now. Ask staff.");
  return made.status === 502 ? no(503, "The classroom router didn't give us a key. Try again in a few minutes, and ask staff if it goes on.") : made;
}

/** Turns off one of their own keys for good, or one of a team they're on. */
export async function turnOffOwnKey(db: Db, { stopper, readUse }: Omit<Routers, "maker">, { userId, id }: { userId: string; id: string }, fetcher: typeof fetch = fetch): Promise<{ ok: true } | Refused> {
  const key = await db.routerKey.findFirst({ where: { id, OR: [{ userId }, { team: onTeam(userId) }] }, select: { routerId: true } });
  if (!key) return no(404, "That key isn't yours. Reload the page to see the ones you have.");
  if (!stopper) return no(503, "Turning off keys isn't set up here yet.");
  const use = await readUse();
  if (use.state !== "ok") return no(503, "The classroom router isn't answering, so the key still works. Try again in a minute. If it can't wait, tell staff.");
  const now = [...use.keys, ...use.models].find(({ id }) => id === key.routerId);
  // Without it, they could make a new one in place of the one that staff paused.
  if (now?.state === "paused") return no(409, "This key is paused, so it doesn't work now. Ask staff about it.");
  const result = await setKeyState(db, stopper, { actorId: userId, routerId: key.routerId, state: "off" }, fetcher);
  if (result.ok || result.status === 404) return result.ok ? { ok: true } : no(409, "The classroom router doesn't have that key anymore.");
  return no(result.status === 409 ? 409 : 503, result.status === 409 ? "That key is off already." : "We couldn't tell if that worked. Reload the page in a minute and look at the key. If it still works, tell staff.");
}

export type OwnKey = {
  /** Ours. It's never the router's id, and never works as a key. */
  id: string;
  name: string;
  kind: KeyKind;
  environment: KeyEnvironment | null;
  /** Like "is paused". Null while it works, or when the router didn't say. */
  stopped: string | null;
  /** They can turn it off here. */
  canTurnOff: boolean;
  lastDay: string | null;
  /** Null when the router didn't say. */
  use: KeyUse30 | null;
  /** An EPL partner owns the model backend it uses. */
  partner: boolean;
};
/** The keys of one person or one team, with each set of limits once. */
export type OwnKeys = { /** Null for their own. */ team: { id: string; name: string; cohort: string } | null; keys: OwnKey[]; /** What the working keys spend, by key when they don't share. */ limits: { names: string[]; parts: KeyPart[] }[]; /** Why they can't make one more, or null. */ whyNot: string | null };

/** What they call a key, or what it's for when nobody gave it a name. */
const nameOf = (name: string | null, kind: KeyKind) => name ?? (kind === "CODE" ? "Claude Code" : "Models");
const KEYS = { orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }], select: { id: true, routerId: true, name: true, kind: true, environment: true } };
const theirs = (userId: string) => ({ where: onTeam(userId), orderBy: [{ cohort: { startsOn: { sort: "desc" as const, nulls: "last" as const } } }, { name: "asc" as const }], select: { id: true, name: true, semester: { select: SEMESTER_NAME }, keys: KEYS } });

/** Everything on their page about keys. `readKeyUse` is asked for each key that isn't off. */
export async function loadOwnKeys(db: Db, userId: string, { readUse, readKeyUse, canMake, canTurnOff }: { readUse: () => Promise<CodeUse>; readKeyUse: (routerId: string) => Promise<KeyUse30 | null>; /** The platform can make keys. */ canMake: boolean; /** It can turn them off, which it can also do without making any. */ canTurnOff: boolean }, now = new Date()): Promise<{ own: OwnKeys; teams: OwnKeys[] }> {
  const [mine, teams, refusal, use] = await Promise.all([db.routerKey.findMany({ where: { userId }, ...KEYS }), db.team.findMany(theirs(userId)), mayMake(db, userId, null), readUse()]);
  const known = new Map(use.state === "ok" ? [...use.keys, ...use.models].map((key) => [key.id, key]) : []);
  const all = [...mine, ...teams.flatMap(({ keys }) => keys)];
  const onPartners = await keysOnPartners(db, all.map(({ routerId }) => routerId));
  const used = new Map(await Promise.all(all.filter(({ routerId }) => known.get(routerId)?.state !== "off").map(async ({ routerId }) => [routerId, await readKeyUse(routerId)] as const)));
  const toKeys = (rows: typeof mine, team: OwnKeys["team"]): OwnKeys => ({
    team,
    keys: rows.map(({ id, routerId, name, kind, environment }): OwnKey => {
      const key = known.get(routerId);
      return { id, name: nameOf(name, kind), kind, environment, stopped: key ? stopped(key, now) : null, canTurnOff: canTurnOff && (key ? works(key, now) : use.state === "ok"), lastDay: key ? lastDay(key.expires) : null, use: used.get(routerId) ?? null, partner: onPartners.has(routerId) };
    }),
    limits: limitsFor(rows.flatMap(({ routerId, name, kind }) => { const key = known.get(routerId); return key && works(key, now) ? [{ ...key, name: nameOf(name, kind) }] : []; })),
    whyNot: refusal ? (team ? "Only fellows who are in a cohort now can make one for the team. Ask staff." : refusal.message) : !canMake ? NOT_SET_UP : whyNoMore(rows, use, now),
  });
  return { own: toKeys(mine, null), teams: teams.map(({ keys, semester, ...team }) => toKeys(keys, { ...team, cohort: semesterName(semester) })) };
}

/** Keys that share their limits are one line, with every part that any of them works for. */
function limitsFor(keys: ModelKey[]): OwnKeys["limits"] {
  const ids = [...new Set(keys.map(limitsOf))];
  return ids.map((id) => keys.filter((key) => limitsOf(key) === id)).flatMap((group) => {
    const parts = new Map(group.flatMap(({ parts }) => parts ?? []).map((part) => [part.name, part]));
    return parts.size > 0 ? [{ names: group.map(({ name }) => name), parts: [...parts.values()] }] : [];
  });
}

/** The last day of a new key of their own, for the page that makes it. */
export const lastDayOfNew = (now: Date) => lastDay(new Date(`${nextMiddleOfMay(now)}T17:00:00Z`).toISOString());

/** What the page for a new key needs. Null when they can't make one, or aren't on that team. */
export async function loadNewKey(db: Db, userId: string, teamId: string | null, { readUse, canMake }: { readUse: () => Promise<CodeUse>; canMake: boolean }, now = new Date()): Promise<{ team: { id: string; name: string } | null } | null> {
  if (!canMake || (await mayMake(db, userId, teamId))) return null;
  const [team, rows] = await Promise.all([teamId === null ? null : db.team.findUnique({ where: { id: teamId }, select: { id: true, name: true } }), db.routerKey.findMany({ where: teamId === null ? { userId } : { teamId }, select: { routerId: true } })]);
  return whyNoMore(rows, rows.length > 0 ? await readUse() : { state: "unavailable" }, now) ? null : { team };
}
