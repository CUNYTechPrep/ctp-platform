// The router keys that people make themselves: their own, and the ones of the teams they're on (docs/ai.md). Everything here
// is only about whoever is signed in. The pages and routes pass their id from the session.
// Server only. The key itself goes to them once, in the answer to the request that made it, and nowhere else.

import { z } from "zod";

import type { Db, Tx } from "../auth/store";
import { SEMESTER_NAME, semesterName } from "../semesters";
import { ownersToTell, withoutBrought } from "./backend-keys";
import { limitsOf, type CodeUse, type ModelKey } from "./code-use";
import { answersTo, createRouterKey, notNow, ofOwner, SHARING_UNKNOWN, sharesWithFor, type KeyOwner, type OwnKeyRules, type Router } from "./create-router-key";
import { lastDay, nextMiddleOfMay, stopped, works } from "./key-dates";
import type { Backends, ToldOwner } from "./backends";
import { isBroughtModel } from "./brought";
import { KEY_NAME_MAX, MOST_KEYS, TEAM_WITHOUT_PROJECT, type KeyEnvironment } from "./key-owner";
import { canCheck, LIMIT_ORDER, partsOf, type KeyPart, type LimitName, type RouterLimit, type RouterLimits } from "./limit-names";
import { modelsOf, modelsRefusal } from "./model-grants";
import { isMix, isModel, keyModelsSchema, type ModelName } from "./models";
import type { Refused } from "./router-change";
import { NO_PROJECT, onTeam, refusalFor, teamKeySchema, type KeyKind, type Refusal } from "./router-keys";
import type { KeyUse30 } from "./router-usage";
import { readRouterLimits, saveKeyLimits } from "./router-limits";
import { setKeyState } from "./stop-router-key";
import { auditNoteSchema, NOTE_NEEDED, saysWhy } from "../admin/audit-note";
import { loadWho } from "../admin/roles";
import { can } from "../permissions";

type Reads = Db | Tx;

/** The router makes only so many keys a day for everyone together, so one person can't use them up. */
const MOST_A_DAY = 10;
const DAY = 24 * 60 * 60 * 1000;

export const newOwnKeySchema = z
  .strictObject({
    name: z.string().trim().min(1, "Give the key a name.").max(KEY_NAME_MAX, `A name has at most ${KEY_NAME_MAX} characters.`).regex(/^(?!sk-)[^\p{Cc}]*$/u, "That looks like a key. Give it a name instead."),
    /** What it's for: some of the ones that this person or team may use. */
    models: keyModelsSchema,
    team: teamKeySchema.optional(),
    /** Only for staff: the key has limits of its own. The ones that aren't in it are like every key's. */
    limits: z.partialRecord(z.enum(LIMIT_ORDER as [LimitName, ...LimitName[]]), z.number().nonnegative().max(1_000_000)).optional(),
    note: auditNoteSchema,
  })
  .refine(({ models, team }) => !team || !models.includes("code"), "A team's key is for the models.")
  .refine(({ team, limits }) => !team || !limits, "The keys of a team share their limits.")
  .refine(({ limits, note }) => Object.keys(limits ?? {}).length === 0 || saysWhy(note), { path: ["note"], message: NOTE_NEEDED });
export const turnOffSchema = z.strictObject({ id: z.uuid() });

const no = <Status extends 403 | 404 | 409 | 422 | 503>(status: Status, message: string) => ({ ok: false, status, message }) as const;
const NOT_ON_TEAM = no(404, "You're not on that team.");
const NO_ANSWER = "The classroom router isn't answering, so you can't make a key right now. Try again in a minute.";
const LIMITS_UNKNOWN = "The classroom router didn't say what the limits of your keys are, so you can't make one with its own right now. Try again in a minute, and ask staff if it goes on.";
export const NOT_SET_UP = "Making keys isn't set up here yet.";
const NOTHING = "There's no model to make a key for yet. Ask staff.";
const MOST = `That's ${MOST_KEYS} working keys, and there can't be more. Turn off one that nobody uses first.`;

/** Why this person can't get a key for themselves or for that team, or null. */
async function mayMake(db: Reads, userId: string, teamId: string | null): Promise<Refusal | null> {
  const refusal = await refusalFor(db, userId);
  if (refusal) return refusal.status === 409 ? { ...refusal, message: teamId ? "Only fellows who are in a cohort now can make a key for their team. Ask staff." : "You can't make a key right now. Ask staff if you think you should." } : refusal;
  if (teamId === null) return null;
  const team = await db.team.findFirst({ where: { id: teamId, ...onTeam(userId) }, select: { noProject: true } });
  return !team ? NOT_ON_TEAM : team.noProject ? NO_PROJECT : null;
}

type Row = { routerId: string };
/**
 * Why there can't be one more key, by what the router says about the ones they have. Null when there can.
 * A key that isn't in its list yet counts as a working one.
 */
export function whyNoMore(rows: readonly Row[], use: CodeUse, now: Date, /** The new one doesn't share theirs. */ ownLimits = false): string | null {
  if (rows.length === 0) return null;
  if (use.state !== "ok") return use.state === "off" ? NOT_SET_UP : NO_ANSWER;
  const known = new Map([...use.keys, ...use.models].map((key) => [key.id, key]));
  // Staff pause a key when something is wrong, and a new one would go around that.
  if (rows.some(({ routerId }) => known.get(routerId)?.state === "paused")) return "A key here is paused, so there can't be a new one. Ask staff about it.";
  // An older router would give the new key limits of its own.
  if (!use.sharing && !ownLimits) return "For now there can be one key. Ask staff when you need another one.";
  return rows.filter(({ routerId }) => works(known.get(routerId) ?? {}, now)).length >= MOST_KEYS ? MOST : null;
}

/**
 * The same for a key with limits of its own, for someone who can't set amounts: so many sets of limits in one month,
 * also when some of the keys are off. It counts what works, what was made this month and what was used this month.
 */
export function whyNoMoreLimits(rows: readonly (Row & { createdAt: Date })[], use: CodeUse, now: Date): string | null {
  const month = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const known = new Map(use.state === "ok" ? [...use.keys, ...use.models].map((key) => [key.id, key]) : []);
  const counted = rows.flatMap(({ routerId, createdAt }) => {
    const key: Pick<ModelKey, "id" | "shares" | "state" | "expires" | "parts"> = known.get(routerId) ?? { id: routerId };
    // Without its numbers we can't tell that nobody used it.
    const used = key.parts?.some(({ period, used }) => period === "month" && used > 0) ?? true;
    return works(key, now) || createdAt.getTime() >= month || used ? [limitsOf(key)] : [];
  });
  return new Set(counted).size >= MOST_KEYS ? `You had ${MOST_KEYS} keys with limits of their own this month, and there can't be more. Wait until the 1st, or ask staff.` : null;
}

/**
 * The lower limits that staff set on any of this person's keys, for a new one that doesn't share them. Null when we can't
 * tell now: a number that the router leaves out isn't the same as no lower limit.
 */
async function lowerLimits(rows: readonly (Row & { kind: KeyKind })[], use: CodeUse, models: readonly ModelName[], readLimits: () => Promise<RouterLimits>): Promise<Partial<Record<LimitName, number>> | null> {
  if (rows.length === 0) return {};
  if (use.state !== "ok") return null;
  const all = [...use.keys, ...use.models];
  const known = new Map(all.map((key) => [key.id, key]));
  // Its keys of the same kind have to be there. One that counts as coding can be for more, so it always has to.
  const kinds = [...(models.includes("code") ? ["CODE"] : []), ...(models.some((name) => name !== "code") ? ["MODELS"] : [])];
  const parts = partsOf(models);
  if (rows.some((row) => (row.kind === "CODE" || kinds.includes(row.kind)) && !known.has(row.routerId))) return null;
  // One that shares has the limits of another key, which may be nobody's now.
  const sets = new Set(rows.flatMap(({ routerId }) => { const key = known.get(routerId); return key ? [limitsOf(key)] : []; }));
  const same = [...use.keys.filter(({ can }) => kinds.includes("CODE") || !can || isMix(can)), ...(kinds.includes("MODELS") ? use.models : [])].filter((key) => sets.has(limitsOf(key)));
  if (same.some(({ parts }) => !parts)) return null;
  const set = all.filter((key) => sets.has(limitsOf(key))).flatMap(({ parts = [] }) => parts).flatMap(({ name, limit, own }) => (own && limit !== null && parts.includes(name) ? [{ name, limit }] : []));
  // An older router has no monthly limit for Claude. One that has it for every key also has to say it for these.
  const noMonth = same.some(({ parts = [] }) => parts.some(({ name }) => name === "claude") && !parts.some(({ name }) => name === "claude_month"));
  if (set.length === 0 && !noMonth) return {};
  const general = await readLimits();
  if (general.state !== "ok" || (noMonth && canCheck(general))) return null;
  const lower: Partial<Record<LimitName, number>> = {};
  for (const { name, limit } of set) {
    const every = general.limits.find((one) => one.name === name);
    if (!every) return null;
    if (limit < Math.min(every.value ?? Infinity, lower[name] ?? Infinity)) lower[name] = limit;
  }
  return lower;
}

/** What has to hold when the request is written down. Two requests at once wait for each other here, so together they can't get more than there can be. */
async function oneMore(tx: Tx, { actorId, owner, models, seen, now }: { actorId: string; owner: KeyOwner; models: readonly ModelName[]; /** The keys that whyNoMore() looked at. */ seen: readonly string[]; now: Date }): Promise<Refusal | null> {
  const refusal = await mayMake(tx, actorId, "teamId" in owner ? owner.teamId : null);
  if (refusal) return refusal;
  const not = (await notNow(tx, owner, seen, now)) ?? (await modelsRefusal(tx, owner, models));
  if (not) return not;
  const asks = await tx.auditLog.findMany({ where: { actorId, action: "router_key.create_asked", createdAt: { gt: new Date(now.getTime() - DAY) }, OR: [{ metadata: { path: ["own"], equals: true } }, ofOwner(owner)] }, select: { id: true } });
  const answerTo = await answersTo(tx, asks);
  return asks.filter(({ id }) => answerTo(id)?.action !== "router_key.create_refused").length >= MOST_A_DAY ? no(409, `You made ${MOST_A_DAY} keys in a day. Try again tomorrow, or ask staff.`) : null;
}

/** Whether someone can have keys with limits of their own, and may set those. The second one takes `keys.staff`, like the limits of any key of staff. */
async function staffLimits(db: Reads, userId: string): Promise<{ own: boolean; amounts: boolean }> {
  const who = await loadWho(db, userId);
  const own = who?.roles.includes("STAFF") ?? false;
  return { own, amounts: own && can(who!, "keys.staff") };
}
const ONLY_STAFF = "Only staff can have a key with limits of its own.";
const NOT_AMOUNTS = "Your staff roles don't cover setting limits, so leave them as they are for every key.";

export type OwnKeyResult = { ok: true; key: string; name: string; expires: string | null } | Refused;
/** Null means that it isn't set up. `use` is asked fresh, because a minute can matter here. */
export type Routers = { maker: Router | null; stopper: Router | null; /** Sets the limits of one key. */ limiter?: Router | null; readUse: () => Promise<CodeUse>; /** From canMix(). */ readMix?: () => Promise<boolean> };

/** Makes a key for this person or for a team they're on. It spends the same limits as the ones they have, unless someone on staff asks for its own. */
export async function createOwnKey(db: Db, { maker, stopper, limiter = null, readUse, readMix = async () => false }: Routers, { userId, name, models, team, limits, note }: { userId: string } & z.infer<typeof newOwnKeySchema>, fetcher: typeof fetch = fetch, now = new Date()): Promise<OwnKeyResult> {
  const refusal = await mayMake(db, userId, team?.id ?? null);
  if (refusal) return refusal;
  // Without the second one, a key that goes wrong couldn't be turned off again.
  if (!maker || !stopper) return no(503, NOT_SET_UP);
  const amounts = Object.keys(limits ?? {}) as LimitName[];
  const may = limits ? await staffLimits(db, userId) : { own: false, amounts: false };
  if (limits) {
    if (!may.own) return no(403, ONLY_STAFF);
    if (amounts.length > 0 && !may.amounts) return no(403, NOT_AMOUNTS);
    if (amounts.length > 0 && !limiter) return no(503, "Setting limits isn't set up yet.");
    if (!amounts.every((each) => partsOf(models).includes(each))) return no(422, "One of these limits isn't for what this key does.");
  }
  const owner: KeyOwner = team ? { teamId: team.id } : { userId };
  const [all, use] = await Promise.all([db.routerKey.findMany({ where: owner, select: { routerId: true, kind: true, createdAt: true } }), readUse()]);
  const rows = await withoutBrought(db, all);
  const why = whyNoMore(rows, use, now, limits !== undefined) ?? (limits && !may.amounts ? whyNoMoreLimits(rows, use, now) : null);
  if (why) return no(use.state === "ok" ? 409 : 503, why);
  const lower = limits && !may.amounts ? await lowerLimits(rows, use, models, () => readRouterLimits(limiter, fetcher)) : {};
  if (!lower) return no(503, LIMITS_UNKNOWN);
  const start = { ...limits, ...lower };
  const sharesWith = limits ? null : await sharesWithFor(db, owner, use);
  if (sharesWith === "unknown") return SHARING_UNKNOWN;
  const seen = all.map(({ routerId }) => routerId);
  const first = (tx: Tx) => oneMore(tx, { actorId: userId, owner, models, seen, now });
  const own: OwnKeyRules = {
    name,
    last: async (tx) => {
      const not = (await mayMake(tx, userId, team?.id ?? null)) ?? (await modelsRefusal(tx, owner, models));
      if (not || !limits) return not;
      const still = await staffLimits(tx, userId);
      return !still.own ? no(409, ONLY_STAFF) : may.amounts && !still.amounts ? no(409, NOT_AMOUNTS) : null;
    },
    // Nobody has the key yet, so it's never used with other limits than these.
    ...(Object.keys(start).length > 0
      ? { finish: async (routerId: string): Promise<Refused | null> => {
          const saved = await saveKeyLimits(db, limiter, { actorId: userId, routerId, limits: start, note: amounts.length > 0 ? note : "The same as another key of theirs" }, fetcher);
          if (saved.ok) return null;
          return saved.over ? no(409, "With these limits, all keys together could spend more than there is, so there's no new key. Try lower ones.") : no(saved.status === 422 ? 422 : 409, saved.status === 422 ? "The classroom router didn't take one of these limits, so there's no new key." : "We couldn't set these limits, so there's no new key. Try again in a minute.");
        } }
      : {}),
  };
  const made = await createRouterKey(db, maker, { actorId: userId, models, mixes: isMix(models) && (await readMix()), sharesWith, first, own, ...(team ? { userId: null, team, lastDay: null } : { userId, lastDay: nextMiddleOfMay(now) }) }, fetcher, stopper);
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
  /** What it works for. Null when the router didn't say. */
  models: string[] | null;
  environment: KeyEnvironment | null;
  /** Like "is paused". Null while it works, or when the router didn't say. */
  stopped: string | null;
  /** They can turn it off here. */
  canTurnOff: boolean;
  lastDay: string | null;
  /** Null when the router didn't say. */
  use: KeyUse30 | null;
  /** Whoever owns the model backend it uses, when that isn't CTP or they themselves. */
  owner: ToldOwner | null;
};
/** The keys of one person or one team, with each set of limits once. */
export type OwnKeys = { /** Null for their own. */ team: { id: string; name: string; cohort: string } | null; /** What they can make a key for. */ may: ModelName[]; keys: OwnKey[]; /** What the working keys spend, by key when they don't share. */ limits: { names: string[]; parts: KeyPart[] }[]; /** Why they can't make one more, or null. */ whyNot: string | null; /** A new one can have limits of its own. */ ownLimits?: true };

/** What they call a key, or what it's for when nobody gave it a name. */
const nameOf = (name: string | null, kind: KeyKind) => name ?? (kind === "CODE" ? "Coding" : "Models");
const KEYS = { orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }], select: { id: true, routerId: true, name: true, kind: true, environment: true, createdAt: true } };
const theirs = (userId: string) => ({ where: onTeam(userId), orderBy: [{ cohort: { startsOn: { sort: "desc" as const, nulls: "last" as const } } }, { name: "asc" as const }], select: { id: true, name: true, noProject: true, semester: { select: SEMESTER_NAME }, keys: KEYS } });

/** For staff: why they can't make one more in either way, or null. */
const whyNot = (rows: readonly (Row & { createdAt: Date })[], use: CodeUse, now: Date, amounts: boolean) => (whyNoMore(rows, use, now) === null ? null : (whyNoMore(rows, use, now, true) ?? (amounts ? null : whyNoMoreLimits(rows, use, now))));

/** Everything on their page about keys. `readKeyUse` is asked for each key that isn't off. */
export async function loadOwnKeys(db: Db, userId: string, { readUse, readBackends, readKeyUse, canMake, canTurnOff }: { readUse: () => Promise<CodeUse>; readBackends: () => Promise<Backends>; readKeyUse: (routerId: string) => Promise<KeyUse30 | null>; /** The platform can make keys. */ canMake: boolean; /** It can turn them off, which it can also do without making any. */ canTurnOff: boolean }, now = new Date()): Promise<{ own: OwnKeys; /** Their keys for the backends of partners. */ partners: OwnKey[]; teams: OwnKeys[] }> {
  const [every, teams, refusal, use, staff] = await Promise.all([db.routerKey.findMany({ where: { userId }, ...KEYS }), db.team.findMany(theirs(userId)), mayMake(db, userId, null), readUse(), staffLimits(db, userId)]);
  const known = new Map(use.state === "ok" ? [...use.keys, ...use.models].map((key) => [key.id, key]) : []);
  const all = [...every, ...teams.flatMap(({ keys }) => keys)];
  const ours = new Set((await withoutBrought(db, all)).map(({ routerId }) => routerId));
  const owners = await ownersToTell(db, userId, all.map(({ routerId }) => routerId), readBackends);
  const used = new Map(await Promise.all(all.filter(({ routerId }) => known.get(routerId)?.state !== "off").map(async ({ routerId }) => [routerId, await readKeyUse(routerId)] as const)));
  const mine = every.filter(({ routerId }) => ours.has(routerId));
  const toKey = ({ id, routerId, name, kind, environment }: (typeof every)[number]): OwnKey => {
    const partner = !ours.has(routerId);
    const key = known.get(routerId);
    return { id, name: nameOf(name, kind), kind, models: key?.can?.filter((model) => (partner ? isBroughtModel(model) : isModel(model))) ?? null, environment, stopped: key ? stopped(key, now) : null, canTurnOff: canTurnOff && (key ? works(key, now) : use.state === "ok"), lastDay: key ? lastDay(key.expires) : null, use: used.get(routerId) ?? null, owner: partner ? "PARTNER" : (owners.get(routerId)?.owner ?? null) };
  };
  const toKeys = (all: typeof mine, team: OwnKeys["team"], may: ModelName[], noProject = false): OwnKeys => {
    // One for a partner's backend has limits of its own, and doesn't count for how many there can be.
    const rows = all.filter(({ routerId }) => ours.has(routerId));
    return {
      team,
      may,
      keys: all.map(toKey),
      limits: limitsFor(workingOf(rows, known, now)),
      whyNot: noProject ? TEAM_WITHOUT_PROJECT : refusal ? (team ? "Only fellows who are in a cohort now can make one for the team. Ask staff." : refusal.message) : !canMake ? NOT_SET_UP : may.length === 0 ? NOTHING : team === null && staff.own ? whyNot(rows, use, now, staff.amounts) : whyNoMore(rows, use, now),
      ...(team === null && staff.own ? { ownLimits: true as const } : {}),
    };
  };
  const [may, ...theirsMay] = await Promise.all([modelsOf(db, { userId }), ...teams.map(({ id }) => modelsOf(db, { teamId: id }))]);
  return { own: toKeys(mine, null, may), partners: every.filter(({ routerId }) => !ours.has(routerId)).map(toKey), teams: teams.map(({ keys, semester, noProject, ...team }, index) => toKeys(keys, { ...team, cohort: semesterName(semester) }, theirsMay[index]!, noProject)) };
}

export type TeamLimits = { id: string; name: string; limits: OwnKeys["limits"] };

/** What the working keys of their teams used, and the limits of each. Only teams with such a key. */
export async function loadTeamLimits(db: Db, userId: string, readUse: () => Promise<CodeUse>, now = new Date()): Promise<TeamLimits[]> {
  const teams = await db.team.findMany(theirs(userId));
  const ours = await withoutBrought(db, teams.flatMap(({ keys }) => keys));
  // Most teams have none, and then there's nothing to ask the router.
  if (ours.length === 0) return [];
  const use = await readUse();
  if (use.state !== "ok") return [];
  const known = new Map([...use.keys, ...use.models].map((key) => [key.id, key]));
  return teams.flatMap(({ id, name, keys }) => {
    const limits = limitsFor(workingOf(keys.filter(({ routerId }) => ours.some((key) => key.routerId === routerId)), known, now));
    return limits.length > 0 ? [{ id, name, limits }] : [];
  });
}

/** The ones that work now, with what the router says about them and the name that people here gave them. */
const workingOf = (rows: { routerId: string; name: string | null; kind: KeyKind }[], known: Map<string, ModelKey>, now: Date) =>
  rows.flatMap(({ routerId, name, kind }) => {
    const key = known.get(routerId);
    return key && works(key, now) ? [{ ...key, name: nameOf(name, kind) }] : [];
  });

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

export type NewKeyPage = {
  team: { id: string; name: string } | null;
  /** What the key can be for. */
  may: ModelName[];
  /** It can be for coding and other models together. */
  mixes: boolean;
  /** The key can spend the limits of the ones they have, or it's their first one. */
  canShare: boolean;
  /** For staff: the key can have limits of its own. */
  own: { /** They have other keys, so there's something to pick. */ others: boolean; /** The ones for every key, when they may set others here. */ limits: RouterLimit[] | null } | null;
};
/** What the page for a new key needs. Null when they can't make one, or aren't on that team. */
export async function loadNewKey(db: Db, userId: string, teamId: string | null, { readUse, readLimits, readMix = async () => false, canMake }: { readUse: () => Promise<CodeUse>; readMix?: () => Promise<boolean>; readLimits: () => Promise<RouterLimits>; canMake: boolean }, now = new Date()): Promise<NewKeyPage | null> {
  if (!canMake || (await mayMake(db, userId, teamId))) return null;
  const [team, all, may] = await Promise.all([teamId === null ? null : db.team.findUnique({ where: { id: teamId }, select: { id: true, name: true } }), db.routerKey.findMany({ where: teamId === null ? { userId } : { teamId }, select: { routerId: true, createdAt: true } }), teamId === null ? staffLimits(db, userId) : { own: false, amounts: false }]);
  const rows = await withoutBrought(db, all);
  const use: CodeUse = rows.length > 0 ? await readUse() : { state: "unavailable" };
  const canShare = whyNoMore(rows, use, now) === null;
  const canOwn = may.own && whyNoMore(rows, use, now, true) === null && (may.amounts || whyNoMoreLimits(rows, use, now) === null);
  if (!canShare && !canOwn) return null;
  const models = await modelsOf(db, teamId === null ? { userId } : { teamId });
  if (models.length === 0) return null;
  const [limits, mixes] = await Promise.all([may.amounts ? readLimits() : null, isMix(models) ? readMix() : false]);
  return { team, may: models, mixes, canShare, own: canOwn ? { others: rows.length > 0, limits: limits?.state === "ok" && canCheck(limits) ? limits.limits : null } : null };
}
