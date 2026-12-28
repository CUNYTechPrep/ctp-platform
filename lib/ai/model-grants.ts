// Which models each person and team may use, and the change of it (docs/ai.md). A key never gets more here: whoever is
// given a model makes a new key for it. Taking one away takes it off their keys first, so what we save is never less
// than what a key can do. Server only. The rules for who may do it are the ones for their keys (lib/admin/scope.ts).

import type { BatchPlan, BatchResult } from "../admin/batch-words";
import { loadWho, NOT_STAFF_NOW } from "../admin/roles";
import { fellowPlaces, keyRefusal, mayHandleKeys } from "../admin/scope";
import { writeAudit } from "../admin/write-audit";
import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { logError } from "../observability/log";
import { can as allows, keysFor, type Who } from "../permissions";
import { rolesOf } from "../roles";
import { SEMESTER_NAME, semesterName } from "../semesters";
import type { CodeUse, ModelKey } from "./code-use";
import { notNow, type KeyOwner, type Router } from "./create-router-key";
import { works } from "./key-dates";
import { claimModels, type Claim } from "./model-claim";
import { beyond, kindOf, mayUse, modelsInWords, type ModelName } from "./models";
import { ask, checkChange, makeChange, nextToKeys, ofKey } from "./router-change";

type Reads = Db | Prisma.TransactionClient;
const SAVED = { select: { models: true } } as const;

/** What this person or team may use now. Nothing for one that isn't there. */
export async function modelsOf(db: Reads, owner: KeyOwner): Promise<ModelName[]> {
  if ("teamId" in owner) {
    const team = await db.team.findUnique({ where: { id: owner.teamId }, select: { modelGrant: SAVED } });
    return team ? mayUse({ saved: team.modelGrant?.models ?? null, team: true }) : [];
  }
  const user = await db.user.findUnique({ where: { id: owner.userId }, select: { role: true, extraRoles: true, modelGrant: SAVED } });
  return user ? mayUse({ saved: user.modelGrant?.models ?? null, team: false, staff: rolesOf(user).includes("STAFF") }) : [];
}

/** Why a key for these can't be made for them, or null. */
export async function modelsRefusal(db: Reads, owner: KeyOwner, models: readonly ModelName[]) {
  const may = await modelsOf(db, owner);
  const not = models.filter((name) => !may.includes(name));
  return not.length === 0 ? null : ({ ok: false, status: 409, message: `No key was made. ${"teamId" in owner ? "This team" : "This account"} can't use ${modelsInWords(not)}. Staff can change that.` } as const);
}

const MINUTE = 60_000;
let known: { at: number; url: string; mixes: boolean } | null = null;
/** Whether a key can be for Claude Code and other models together. The router says which models it has since it can do that. */
export async function canMix(router: Router | null, fetcher: typeof fetch = fetch): Promise<boolean> {
  const address = nextToKeys(router, "models");
  if (!router || !address) return false;
  if (known && known.url === address && Date.now() - known.at < MINUTE) return known.mixes;
  let mixes = false;
  try {
    const response = await ask(router, address, 3_000, fetcher);
    await response.body?.cancel().catch(() => {});
    mixes = response.ok;
  } catch {
    logError("router.models.no_answer");
  }
  known = { at: Date.now(), url: address, mixes };
  return mixes;
}

type Change = { actorId: string; who: Who; give: readonly ModelName[]; take: readonly ModelName[]; note?: string; check: boolean; now?: Date; /** How long to wait for another change of the same person or team. */ patience?: number };
type Row = { routerId: string; createdAt: Date };
type Narrow = { routerId: string; name: string; /** What it works for afterwards. */ scopes: string[] };
type Planned = BatchPlan & { owner: KeyOwner; team: string | null; keys: Narrow[] };

const NO_ANSWER = "The classroom router didn't say what their keys work for. Try again in a minute.";
const CANT_TAKE = "One of their keys works for it, and the platform can't take a model off a key yet. Turn that key off first.";

/** The keys that lose something, or why we can't tell. */
function toNarrow(rows: readonly Row[], use: CodeUse, take: readonly ModelName[], now: Date): Narrow[] | string {
  if (rows.length === 0 || take.length === 0) return [];
  if (use.state !== "ok") return NO_ANSWER;
  const all = new Map<string, ModelKey>([...use.keys, ...use.models].map((key) => [key.id, key]));
  const keys: Narrow[] = [];
  for (const { routerId, createdAt } of rows) {
    const key = all.get(routerId);
    // The router has it, and left out what it works for. That isn't gone.
    if (!key && (!use.listed || use.listed.includes(routerId))) return NO_ANSWER;
    // A new key takes a moment to be in the router's list. One that's gone from there does nothing anymore.
    if (!key && now.getTime() - createdAt.getTime() < 5 * MINUTE) return "One of their keys is very new. Try again in a few minutes.";
    // A paused one can go on later.
    if (!key || !(key.state === "paused" || works(key, now))) continue;
    if (!key.can) return NO_ANSWER;
    const scopes = key.can.filter((name) => !(take as readonly string[]).includes(name));
    if (scopes.length < key.can.length) keys.push({ routerId, name: key.name, scopes });
  }
  return keys;
}

const after = (now: readonly ModelName[], { give, take }: Pick<Change, "give" | "take">) => [...new Set([...now, ...give])].filter((name) => !take.includes(name));

function planOf({ id, name, owner, team, may, rows, refusal }: { id: string; name: string; owner: KeyOwner; team: string | null; may: ModelName[]; rows: Row[]; refusal: string | null }, use: CodeUse, router: Router | null, change: Change, now: Date): Planned {
  const base = { id, name, owner, team };
  // Whoever may not handle their keys doesn't read here what they may use.
  if (refusal) return { ...base, now: null, keys: [], skip: refusal };
  const keys = toNarrow(rows, use, change.take, now);
  const words = may.length > 0 ? modelsInWords(may) : "Nothing";
  if (typeof keys === "string") return { ...base, now: words, keys: [], skip: keys };
  const same = after(may, change).length === may.length && change.give.every((one) => may.includes(one));
  return { ...base, now: words, keys, skip: same && keys.length === 0 ? "It's like that already." : keys.length > 0 && !router ? CANT_TAKE : null };
}

const NOT_THEIR_TEAM = "Your staff roles don't cover the keys of this team.";
/** Why they may not change what this person or team may use, by what's stored now. A change can wait for others, and someone's roles can change meanwhile. */
async function notTheirs(db: Reads, actorId: string, owner: KeyOwner, now: Date): Promise<string | null> {
  const who = await loadWho(db, actorId);
  if (!who) return NOT_STAFF_NOW;
  if ("userId" in owner) return keyRefusal(db, who, owner.userId, now);
  const team = await db.team.findUnique({ where: { id: owner.teamId }, select: { track: true } });
  return team && allows(who, keysFor(team.track)) ? null : NOT_THEIR_TEAM;
}

const ROWS = { select: { routerId: true, createdAt: true } } as const;
async function plansFor(db: Db, owners: { userIds: readonly string[] } | { teamIds: readonly string[] }, use: CodeUse, router: Router | null, change: Change, now: Date): Promise<Planned[]> {
  if ("teamIds" in owners) {
    const teams = await db.team.findMany({ where: { id: { in: [...owners.teamIds] } }, orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true, name: true, track: true, semester: { select: SEMESTER_NAME }, modelGrant: SAVED, keys: ROWS } });
    return teams.map(({ id, name, track, semester, modelGrant, keys }) =>
      planOf({ id, name: semester ? `${name}, ${semesterName(semester)}` : name, owner: { teamId: id }, team: name, may: mayUse({ saved: modelGrant?.models ?? null, team: true }), rows: keys, refusal: allows(change.who, keysFor(track)) ? null : NOT_THEIR_TEAM }, use, router, change, now));
  }
  const people = await db.user.findMany({ where: { id: { in: [...owners.userIds] }, status: { not: "CLOSED" } }, orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true, name: true, email: true, role: true, extraRoles: true, cohortMemberships: fellowPlaces(now), modelGrant: SAVED, routerKeys: ROWS } });
  return people.map((person) => {
    const roles = rolesOf(person);
    return planOf({ id: person.id, name: person.name.trim() || person.email, owner: { userId: person.id }, team: null, may: mayUse({ saved: person.modelGrant?.models ?? null, team: false, staff: roles.includes("STAFF") }), rows: person.routerKeys, refusal: mayHandleKeys(change.who, roles, person.cohortMemberships, now) }, use, router, change, now);
  });
}

const problems = { 400: "The classroom router didn't take this.", 404: "The classroom router doesn't have one of their keys, or can't take a model off a key yet." };

const BUSY = "Someone else is changing what they may use right now. Try again in a minute.";
const TOO_LONG = "This took too long, so what they may use didn't change. Look again in a minute.";
const STILL_WORKS = "One of their keys still works for something it shouldn't, so what they may use didn't change. Look again in a minute.";

type Took = { ok: false; message: string } | { ok: true; seen: string[] };
type Taking = { actorId: string; owner: KeyOwner; take: readonly ModelName[]; note?: string; now: Date; patience?: number; /** Why it may not go on. Asked right before the first key changes. */ refusal: () => Promise<string | null> };
/** `done` is how many keys changed. A change without a clear answer can still arrive at the router, so then the next one waits until it can't. */
type Progress = { done: number; unclear: boolean };
const also = ({ done }: Progress) => (done > 0 ? " Their keys changed already, so save this again." : "");
const no = (message: string) => ({ ok: false, message }) as const;

/** A key that doesn't work for Claude Code anymore counts as one for the models from then on, so a team can have it. */
const notForCode = async (db: Db, routerIds: readonly string[]) => {
  if (routerIds.length > 0) await db.routerKey.updateMany({ where: { routerId: { in: [...routerIds] }, kind: "CODE" }, data: { kind: "MODELS" } });
};

/** Takes models off every key they have, and asks the router again whether they're gone. */
async function takeOffKeys(db: Db, router: Router | null, claim: Claim, { actorId, owner, take, note, now }: Taking, readUse: () => Promise<CodeUse>, fetcher: typeof fetch, progress: Progress): Promise<Took> {
  // Asked again now that nobody else changes them. The first look can be from before another change.
  const rows = await db.routerKey.findMany({ where: owner, ...ROWS });
  const seen = rows.map(({ routerId }) => routerId);
  const first: CodeUse = take.length > 0 && rows.length > 0 ? await readUse() : { state: "off" };
  // Also one that changed earlier without a clear answer.
  if (first.state === "ok") await notForCode(db, first.models.flatMap(({ id }) => (seen.includes(id) ? [id] : [])));
  const keys = toNarrow(rows, first, take, now);
  if (typeof keys === "string") return no(keys);
  if (keys.length > 0 && !router) return no(CANT_TAKE);
  for (const { routerId, scopes } of keys) {
    if (!(await claim.keep())) return no(`${TOO_LONG}${also(progress)}`);
    const result = await makeChange(db, router!, {
      address: ofKey(router!, routerId, "scopes"),
      body: { scopes },
      audit: { actorId, note, targetType: "router_key", targetId: routerId, metadata: { routerId, models: scopes } },
      actions: { asked: "router_key.models_change_asked", changed: "router_key.models_changed", refused: "router_key.models_change_refused" },
      problems,
      // The answer has to be about this key, and with nothing left that was taken away.
      check: (answer) => {
        const { id, scopes: left } = answer as { id?: unknown; scopes?: unknown };
        if (id !== routerId || !Array.isArray(left) || left.some((name) => !scopes.includes(String(name)))) throw new Error("another key, or other models");
      },
    }, fetcher);
    if (!result.ok) {
      progress.unclear = result.unclear === true;
      return no(`${result.message} ${progress.done > 0 ? `${progress.done} of their keys changed, and what they may use didn't.` : "Nothing changed for them."} Look again in a minute.`);
    }
    progress.done += 1;
    if (kindOf(scopes) === "MODELS") await notForCode(db, [routerId]);
  }
  if (keys.length > 0) {
    const use = await readUse();
    const left = toNarrow(rows, use, take, now);
    if (typeof left === "string") return no(`${left}${also(progress)}`);
    const there = use.state === "ok" ? [...use.keys, ...use.models] : [];
    const more = keys.some(({ routerId, scopes }) => there.some(({ id, can }) => id === routerId && can?.some((name) => !scopes.includes(name))));
    if (left.length > 0 || more) return no(STILL_WORKS);
    if (!(await claim.keep())) return no(`${TOO_LONG}${also(progress)}`);
  }
  return { ok: true, seen };
}

/**
 * Takes models off someone's keys, and then saves what goes with that. Waits for another change of the same person or team,
 * so that each one starts from what the one before left. `then` calls `still` in its transaction, once it has the router_keys
 * lock. That says why nothing may be saved, or null.
 */
export async function takeThen<Saved>(db: Db, { router, readUse }: { router: Router | null; readUse: () => Promise<CodeUse> }, taking: Taking, then: (still: (tx: Prisma.TransactionClient) => Promise<string | null>) => Promise<Saved>, fetcher: typeof fetch = fetch): Promise<{ ok: false; message: string; /** It's not theirs to do anymore, so trying again doesn't help. */ refused?: true } | { ok: true; saved: Saved; done: number }> {
  const claim = await claimModels(db, taking.owner, taking.patience).catch(() => null);
  if (!claim) return no(BUSY);
  const progress: Progress = { done: 0, unclear: false };
  try {
    const refusal = await taking.refusal();
    if (refusal) return { ...no(refusal), refused: true };
    const took = await takeOffKeys(db, router, claim, taking, readUse, fetcher, progress);
    if (!took.ok) return took;
    const still = async (tx: Prisma.TransactionClient) => (!(await claim.finish(tx)) ? TOO_LONG : ((await notNow(tx, taking.owner, took.seen, taking.now))?.message ?? null));
    return { ok: true, saved: await then(still), done: progress.done };
  } catch {
    logError("router.model_grants.not_saved");
    return no(`We couldn't save this. Try again in a moment.${also(progress)}`);
  } finally {
    if (!progress.unclear) await claim.release();
  }
}

/** Null when it's saved. */
async function save(db: Db, router: Router | null, plan: Planned, change: Change, readUse: () => Promise<CodeUse>, fetcher: typeof fetch): Promise<string | null> {
  const { actorId, give, take, note, now = new Date(), patience } = change;
  const result = await takeThen(db, { router, readUse }, { actorId, owner: plan.owner, take, note, now, patience, refusal: () => notTheirs(db, actorId, plan.owner, now) }, (still) =>
    db.$transaction(async (tx) => {
      // The same lock as for a new key. So there's never one that was made with what they could use before.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('router_keys'))::text`;
      const not = (await still(tx)) ?? (await notTheirs(tx, actorId, plan.owner, now));
      if (not) return not;
      const before = await modelsOf(tx, plan.owner);
      const models = after(before, { give, take });
      const [added, removed] = [models.filter((name) => !before.includes(name)), before.filter((name) => !models.includes(name))];
      if (added.length + removed.length === 0) return null;
      await tx.modelGrant.upsert({ where: plan.owner, create: { ...plan.owner, models }, update: { models } });
      await writeAudit(tx, { actorId, action: "router_key.grant_changed", ...("teamId" in plan.owner ? { targetType: "team", targetId: plan.owner.teamId } : { targetType: "user", targetId: plan.owner.userId }), metadata: { give: added, take: removed, ...(plan.team ? { team: plan.team } : {}) }, note });
      return null;
    }), fetcher);
  if (!result.ok) return result.message;
  return result.saved && `${result.saved}${also({ done: result.done, unclear: false })}`;
}

/** So many at the same time. Each one waits for the router. */
const AT_ONCE = 5;

/** Gives models to people or teams, or takes them away. With `check` nothing changes. */
export async function changeModels(db: Db, router: Router | null, owners: { userIds: readonly string[] } | { teamIds: readonly string[] }, change: Change, readUse: () => Promise<CodeUse>, fetcher: typeof fetch = fetch): Promise<BatchResult> {
  const now = change.now ?? new Date();
  if ("teamIds" in owners && change.give.includes("code")) return { ok: false, status: 422, message: "Claude Code is for one person, so a team can't have it. Nothing changed." };
  const use: CodeUse = change.take.length > 0 ? await readUse() : { state: "off" };
  const plans = await plansFor(db, owners, use, router, change, now);
  const said = (list: Planned[]): BatchPlan[] => list.map(({ id, name, now: before, skip }) => ({ id, name, now: before, skip }));
  if (change.check) {
    // Taking away always fits, so one key is enough to know that the router can do it.
    const first = plans.find(({ skip, keys }) => skip === null && keys.length > 0)?.keys[0];
    const answer = first && router ? await checkChange(router, { address: ofKey(router, first.routerId, "scopes"), body: { scopes: first.scopes }, problems }, fetcher) : null;
    return answer && !answer.ok ? { ...answer, people: said(plans) } : { ok: true, people: said(plans) };
  }
  const waiting = plans.filter(({ skip }) => skip === null);
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let plan = waiting.shift(); plan; plan = waiting.shift()) plan.skip = await save(db, router, plan, { ...change, now }, readUse, fetcher);
  }));
  return { ok: true, people: said(plans) };
}

const NOT_SAID = "The classroom router didn't say what this key works for, so it stays where it is. Try again in a minute.";
/**
 * What a key works for that its next owner may not use. Staff hear that before they save who has it: `told` is what they
 * read. Null when there's nothing new to say. `use` has to be what the router says now. Ask in the transaction that moves the key.
 */
export async function linkNotice(db: Reads, { routerId, owner, told }: { routerId: string; owner: KeyOwner; told: readonly string[] }, use: CodeUse): Promise<{ message: string; beyond: ModelName[] } | null> {
  if (use.state === "off") return null;
  const key = use.state === "ok" ? [...use.keys, ...use.models].find(({ id }) => id === routerId) : undefined;
  if (!key?.can) return { message: NOT_SAID, beyond: [] };
  const more = beyond(key.can, await modelsOf(db, owner));
  return more.every((name) => told.includes(name)) ? null : { message: `This key also works for ${modelsInWords(more)}, and ${"teamId" in owner ? "this team" : "this person"} may not use that now. Save again if they should have it.`, beyond: more };
}
