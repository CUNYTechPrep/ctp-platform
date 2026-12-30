// Which of the classroom router's keys is whose. The route checks that it's staff who asks.

import { z } from "zod";

import type { Db, Tx } from "../auth/store";
import { isOffCohort, isTeamOffCohort } from "../cohorts/partners";
import { droppedOut, droppedOutAmong, isDroppedOut, teachesOrHelps } from "../cohorts/dropped";
import { placesThatCount, storedTeaching, TEACHING } from "../teaching";
import { isStillThere, looksAfter, SEMESTER_NAME, semesterName } from "../semesters";
import { hasRole, rolesOf } from "../roles";
import { fellowPlaces, mayHandleKeys } from "../admin/scope";
import { can, keysFor, TRACKS, type Who } from "../permissions";
import { isShared, type CodeUse } from "./code-use";
import { KEY_ENVIRONMENTS, TEAM_WITHOUT_PROJECT, type KeyEnvironment, type KeyHolder } from "./key-owner";
import { isBrought, ownedAccountOf, recordBackendIn, recordNewHolder, withoutBrought } from "./backend-keys";
import { isChanging } from "./model-claim";
import { MODELS, mayUse, type ModelName } from "./models";
import { PLATFORM_KEY, platformKeyOf } from "./platform-key";
import { writeAudits } from "../admin/write-audit";

/** CODE is for coding with an agent and nothing else. MODELS is for the router's other models. */
export const KEY_KINDS = ["CODE", "MODELS"] as const;
export type KeyKind = (typeof KEY_KINDS)[number];

/** The router's id for a key. Never the key, which starts with sk-. */
export const routerIdSchema = z.string().regex(/^(?!sk-)[\w-]{1,32}$/, "That has to be the id of a key, not the key.");
const id = z.string().min(1).max(64);
/** The team that owns a key, and where its project uses it. */
export const teamKeySchema = z.strictObject({ id, environment: z.enum(KEY_ENVIRONMENTS) });
/** With a team there's no person. With neither, it's nobody's. */
export const linkKeySchema = z.object({ routerId: routerIdSchema, kind: z.enum(KEY_KINDS), userId: id.nullable(), team: teamKeySchema.optional(), /** What they read that the key works for, and its next owner may not use. */ told: z.array(z.enum(MODELS as [ModelName, ...ModelName[]])).max(MODELS.length).default([]) }).refine(({ userId, team }) => !team || userId === null);

export type Refusal = { ok: false; status: 404 | 409; message: string };
/** What staff have to read before a key goes to someone else, from linkNotice() in model-grants.ts. */
type Notice = { message: string; beyond: ModelName[] };
export type LinkResult = { ok: true } | (Refusal & Partial<Notice>);

/** The router's ids of someone's keys, without the ones for a partner's backend. The page checks who's asking. */
export async function keysOf(db: Db, userId: string): Promise<{ routerId: string; kind: KeyKind; name: string | null }[]> {
  return withoutBrought(db, await db.routerKey.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { routerId: true, kind: true, name: true } }));
}

/** What they call each key that has a name. */
const named = (keys: { routerId: string; name: string | null }[]): Pick<KeyHolder, "names"> => (keys.some(({ name }) => name) ? { names: Object.fromEntries(keys.flatMap(({ routerId, name }) => (name ? [[routerId, name]] : []))) } : {});

const active = { status: "ACTIVE" } as const;
/**
 * Who can get a key: fellows, staff, and whoever is a TA or an instructor now. Alumni, mentors and
 * partners can't by that role alone. It's the same rule as `inProgram` in lib/homework/access.ts.
 */
export const canHaveKey = (now: Date) => ({ ...active, OR: [{ ...hasRole("FELLOW"), NOT: droppedOut(now) }, hasRole("STAFF"), teachesOrHelps(now)] });

/** Everyone who can get a key, and whoever still has one from before. After them the teams, also without a key when the one who looks may give them one. */
export async function listKeyHolders(db: Db, now = new Date(), who: Who | null = null): Promise<KeyHolder[]> {
  const [rows, teams] = await Promise.all([
    db.user.findMany({
      where: { OR: [canHaveKey(now), { routerKeys: { some: {} } }] },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, email: true, githubLogin: true, role: true, extraRoles: true, status: true, routerKeys: { select: { routerId: true, name: true } }, cohortMemberships: fellowPlaces(now), teachingTracks: TEACHING, modelGrant: { select: { models: true } }, sectionMemberships: { where: looksAfter(now), select: { role: true, section: { select: { semesterId: true, track: true } } } } },
    }),
    listTeams(db, who),
  ]);
  const dropped = await droppedOutAmong(db, rows.map(({ id }) => id), now);
  const people = rows.map(({ id, name, email, githubLogin, status, routerKeys, cohortMemberships, sectionMemberships, teachingTracks, modelGrant, ...user }): KeyHolder => {
    const roles = rolesOf(user);
    // A section deleted while this reads can be gone already.
    const sections = placesThatCount(sectionMemberships.filter(({ section: there }) => there), storedTeaching(roles, teachingTracks), ({ role, section: { semesterId, track } }) => ({ role, semesterId, track }));
    const section = sections.some(({ role }) => role === "INSTRUCTOR") ? "Instructor" : sections.length > 0 ? "TA" : null;
    const as = status !== "ACTIVE" ? null : roles.includes("STAFF") ? "Staff" : (section ?? (roles.includes("FELLOW") && !dropped.has(id) ? "Fellow" : null));
    const mine = who !== null && mayHandleKeys(who, roles, cohortMemberships, now) === null;
    return { id, name, handle: githubLogin ?? email, as, mine, ...(mine ? { may: mayUse({ saved: modelGrant?.models ?? null, team: false, staff: roles.includes("STAFF") }) } : {}), keys: routerKeys.map(({ routerId }) => routerId), ...named(routerKeys) };
  });
  return [...people, ...teams];
}

/** The newest cohort first. */
async function listTeams(db: Db, who: Who | null): Promise<KeyHolder[]> {
  const mine = TRACKS.filter((track) => who !== null && can(who, keysFor(track)));
  const rows = await db.team.findMany({
    where: { OR: [{ keys: { some: {} } }, { track: { in: mine } }] },
    orderBy: [{ cohort: { startsOn: { sort: "desc", nulls: "last" } } }, { cohort: { createdAt: "desc" } }, { semester: { term: "desc" } }, { name: "asc" }, { id: "asc" }],
    select: { id: true, name: true, track: true, noProject: true, semester: { select: SEMESTER_NAME }, modelGrant: { select: { models: true } }, keys: { orderBy: { createdAt: "asc" }, select: { routerId: true, environment: true, name: true } } },
  });
  return rows.flatMap(({ id, name, track, noProject, semester, modelGrant, keys }): KeyHolder[] =>
    isStillThere(semester) ? [{ id, name, handle: semesterName(semester), as: "Team", mine: mine.includes(track), ...(noProject ? { noProject } : {}), ...(mine.includes(track) ? { may: mayUse({ saved: modelGrant?.models ?? null, team: true }) } : {}), keys: keys.map(({ routerId }) => routerId), environments: Object.fromEntries(keys.flatMap(({ routerId, environment }) => (environment ? [[routerId, environment]] : []))), ...named(keys) }] : [],
  );
}

export const DROPPED = "This fellow was dropped from their cohort, so they can't have a key that works. Undo that on the cohort's page first.";

/** Why this account can't get a key, or null when it can. */
export async function refusalFor(db: Pick<Db, "user">, userId: string, now = new Date()): Promise<Refusal | null> {
  if (await db.user.findFirst({ where: { id: userId, AND: [canHaveKey(now)] }, select: { id: true } })) return null;
  if (!(await db.user.findUnique({ where: { id: userId }, select: { id: true } }))) return { ok: false, status: 404, message: "There's no such account." };
  if (await isDroppedOut(db, userId, now)) return { ok: false, status: 409, message: DROPPED };
  return { ok: false, status: 409, message: "Only fellows, TAs, instructors and staff can have a key." };
}

export const ONLY_MODELS = { ok: false, status: 409, message: "Only a key for the models can be a team's. A key for coding is for one person." } as const;
const MODELS_CHANGING = { ok: false, status: 409, message: "Someone is changing which models they may use right now. Try again in a minute." } as const;
export const NO_TEAM = { ok: false, status: 404, message: "There's no such team." } as const;
/** The keys it has stay, and still work. */
export const NO_PROJECT = { ok: false, status: 409, message: TEAM_WITHOUT_PROJECT } as const;

const SHARING_NOT_SAID = "The classroom router didn't say if this key shares its limits with others, so it stays where it is. Try again in a minute.";
/** Why a key can't leave whoever has it: it shares its limits with their other keys, and would go on spending those. `readUse` has to ask the router now. */
export async function sharedRefusal(db: Db, { routerId, userId, team }: Pick<z.infer<typeof linkKeySchema>, "routerId" | "userId" | "team">, readUse: () => Promise<CodeUse>): Promise<string | null> {
  const key = await db.routerKey.findUnique({ where: { routerId }, select: { userId: true, teamId: true } });
  if (!key || (key.userId === userId && key.teamId === (team?.id ?? null))) return null;
  const use = await readUse();
  // Without a router, or with one that's too old for it, no key shares its limits.
  if (use.state === "off" || (use.state === "ok" && !use.sharing)) return null;
  const all = use.state === "ok" ? [...use.keys, ...use.models] : [];
  const one = all.find(({ id }) => id === routerId);
  // Staff can always take one off its owner that the router doesn't have anymore. Nobody else gets it.
  if (!one) return use.state === "ok" && !use.listed?.includes(routerId) && userId === null && !team ? null : SHARING_NOT_SAID;
  return isShared(one, all) ? `This key shares its limits with the other keys of its ${key.teamId ? "team" : "owner"}, so nobody else can have it. Turn it off, and make a new one for whoever needs it.` : null;
}

/** Gives a key to a person or a team, moves it to another one, or with neither takes it off whoever has it. */
export async function linkKey(db: Db, { actorId, routerId, kind, userId, team: asked = null, own, notice }: { actorId: string; routerId: string; kind: KeyKind; userId: string | null; team?: z.infer<typeof teamKeySchema> | null; /** For a key they made themselves: its name, and whether they still may. */ own?: { name: string; refusal: (tx: Tx) => Promise<Refusal | null>; /** The account it's for from the start. */ backend?: string }; /** Asked in the same step as the move, because what the next owner may use can change until then. */ notice?: (tx: Tx) => Promise<Notice | null> }): Promise<LinkResult> {
  return db.$transaction(async (tx): Promise<LinkResult> => {
    // Two people can press the button at once. The second waits here, and then sees what the first did.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('router_keys'))::text`;
    const before = await tx.routerKey.findUnique({ where: { routerId }, select: { id: true, userId: true, kind: true, environment: true, team: { select: { id: true, name: true } } } });
    const not = own ? await own.refusal(tx) : null;
    if (not) return not;
    const team = asked && (await tx.team.findUnique({ where: { id: asked.id }, select: { id: true, name: true, noProject: true } }));
    if (asked && !team) return NO_TEAM;
    if (team && (before?.kind ?? kind) !== "MODELS") return ONLY_MODELS;
    const environment = asked?.environment ?? null;
    if ((before?.userId ?? null) === userId && (before?.team?.id ?? null) === (team?.id ?? null)) {
      if (before && team && before.environment !== environment) {
        await tx.routerKey.update({ where: { id: before.id }, data: { environment } });
        await writeAudits(tx, [{ actorId, action: "router_key.environment_set", targetType: "team", targetId: team.id, metadata: { keyId: before.id, routerId, team: team.name, from: before.environment, to: environment } }]);
      }
      return { ok: true };
    }
    if (team?.noProject) return NO_PROJECT;
    const taken = userId !== null || team !== null;
    // A model is being taken off this key, or off the keys it would join. A new key is one that nobody had, and that change sees it.
    if (before && (await isChanging(tx, [before.team ? { teamId: before.team.id } : { userId: before.userId! }, ...(team ? [{ teamId: team.id }] : userId ? [{ userId }] : [])]))) return MODELS_CHANGING;
    if (taken && (await platformKeyOf(tx)) === routerId) return PLATFORM_KEY;
    if (taken && (await isBrought(tx, routerId))) return { ok: false, status: 409, message: "This key is for an EPL partner's backend, so nobody else can have it. They can make their own on their Keys page." };
    if (userId) {
      const refusal = await refusalFor(tx, userId);
      if (refusal) return refusal;
    }
    const owned = taken ? await ownedAccountOf(tx, routerId) : null;
    if (owned?.staff && owned.staff !== actorId) return { ok: false, status: 409, message: "This key uses the model backend of someone on staff. They have to take it off their backend first." };
    if (owned && !owned.staff && (team ? await isTeamOffCohort(tx, owned.backend, team.id) : userId && (await isOffCohort(tx, owned.backend, userId)))) return { ok: false, status: 409, message: `This key uses the backend of an EPL partner, and this ${team ? "team" : "fellow"} isn't in one of their cohorts. On the Model backends page, give the key back to the usual backends first.` };
    const more = taken && notice ? await notice(tx) : null;
    if (more) return { ok: false, status: 409, ...more };
    // The same key keeps its id when it moves to someone else.
    let id = before?.id ?? "";
    // The name is what the one before called it.
    const owner = { userId, teamId: team?.id ?? null, environment, name: own?.name ?? null };
    if (before && taken) await tx.routerKey.update({ where: { id }, data: { ...owner, pausedByDrop: false, pausedByCohortId: null } });
    else if (before) await tx.routerKey.delete({ where: { id } });
    else id = (await tx.routerKey.create({ data: { routerId, kind, ...owner }, select: { id: true } })).id;
    if (own?.backend) await recordBackendIn(tx, routerId, own.backend);
    else await recordNewHolder(tx, routerId);
    const entry = (action: string, user: string | null, of: { id: string; name: string } | null, where: KeyEnvironment | null) =>
      of ? [{ actorId, action, targetType: "team", targetId: of.id, metadata: { keyId: id, routerId, team: of.name, environment: where } }] : user ? [{ actorId, action, targetType: "user", targetId: user, metadata: { keyId: id, routerId } }] : [];
    await writeAudits(tx, [...(before ? entry("router_key.taken_off", before.userId, before.team, before.environment) : []), ...entry("router_key.given", userId, team, environment)]);
    return { ok: true };
  });
}

/** On the team now, with an open account, and not dropped from its cohort. The same people who see it on their dashboard. */
export const onTeam = (userId: string) => ({ members: { some: { userId, leftAt: null, user: { status: "ACTIVE" as const } } }, cohort: { memberships: { some: { userId, droppedAt: null } } } });

/** Whether the dashboard has a page about keys for them. */
export async function hasOwnKeys(db: Db, userId: string): Promise<boolean> {
  if ((await refusalFor(db, userId)) === null) return true;
  return (await db.routerKey.count({ where: { OR: [{ userId }, { team: onTeam(userId) }] } })) > 0;
}
