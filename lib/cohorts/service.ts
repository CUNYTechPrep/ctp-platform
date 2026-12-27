// Reads and changes cohorts for staff's pages. Whoever has `cohorts.manage` says who is in one, and the staff
// of a track say who's in the track. Every change has its audit entry in the same transaction.
// Server only. The routes check that it's staff, and each change here looks again.

import type { z } from "zod";

import type { Prisma } from "../../generated/prisma/client";
import { lockFor, NOT_STAFF_NOW, writeRoles } from "../admin/roles";
import { adminsOnly, mayMoveTrack, ONLY_ADMINS, OTHER_TRACK, TRACK_FELLOWS } from "../admin/scope";
import type { Db } from "../auth/store";
import { isGoingOn, isoDay, lastDayCame } from "../going-on";
import { can, type TrackName, type Who } from "../permissions";
import { hasRole, rolesOf, type Role } from "../roles";
import { activePlace, keepKeysWithout } from "./dropped";
import { slugFor, type CohortInput, type CohortWhen, type finishSchema, type memberSchema, type partnerSchema, type SeasonName, type trackSchema } from "./cohorts";
import { writeAudit, writeAudits } from "../admin/write-audit";

type Tx = Prisma.TransactionClient;
export type CohortResult = { ok: true } | { ok: false; status: 403 | 404 | 409; message: string };
export type SaveCohortResult = { ok: true; slug: string } | Extract<CohortResult, { ok: false }>;
type By<T> = { actorId: string; now?: Date } & T;

const no = (status: 403 | 404 | 409, message: string) => ({ ok: false, status, message }) as const;
const NO_COHORT = no(404, "There's no such cohort.");
const NO_ACCOUNT = no(404, "There's no such account.");
const NOT_YOURS = no(403, NOT_STAFF_NOW);
const CHANGED = no(409, "Something changed since you opened this page. It shows the latest now, so look again.");
const REOPEN = no(403, "This cohort is over. Only an Admin can open it again, because its TAs and instructors get their classes back.");

const toDay = (day: Date | null) => day && isoDay(day);
const toDate = (day: string) => (day === "" ? null : new Date(`${day}T00:00:00Z`));
/** Two changes to one cohort wait for each other. */
export const lockCohort = (tx: Tx, id: string) => tx.$queryRaw`SELECT id FROM cohorts WHERE id = ${id} FOR UPDATE`;

function whenOf(cohort: { startsOn: Date | null; endsOn: Date | null }, now: Date): CohortWhen {
  if (!isGoingOn(cohort, now)) return "over";
  return cohort.startsOn && cohort.startsOn > now ? "coming" : "now";
}

// --- What the pages show ------------------------------------------------------

/** The people of a cohort: whoever is a fellow in it, was one, or came in as an alum of it. */
const PEOPLE: Role[] = ["FELLOW", "ALUMNI"];
const inIt = { role: { in: PEOPLE }, droppedAt: null, user: { status: { not: "CLOSED" as const } } };

export type CohortRow = { slug: string; name: string; startsOn: string | null; endsOn: string | null; when: CohortWhen; people: number; tracks: Record<TrackName, number>; noTrack: number; partners: number };

export async function listCohorts(db: Db, now = new Date()): Promise<CohortRow[]> {
  const [cohorts, counts] = await Promise.all([
    db.cohort.findMany({ orderBy: [{ year: "desc" }, { season: "desc" }, { name: "asc" }], select: { id: true, slug: true, name: true, startsOn: true, endsOn: true, _count: { select: { partners: true } } } }),
    db.cohortMembership.groupBy({ by: ["cohortId", "track"], where: inIt, _count: { _all: true } }),
  ]);
  return cohorts.map(({ id, slug, name, startsOn, endsOn, _count }) => {
    const mine = counts.filter(({ cohortId }) => cohortId === id);
    const of = (track: TrackName | null) => mine.find((row) => row.track === track)?._count._all ?? 0;
    return { slug, name, startsOn: toDay(startsOn), endsOn: toDay(endsOn), when: whenOf({ startsOn, endsOn }, now), people: mine.reduce((sum, row) => sum + row._count._all, 0), tracks: { WEB_DEV: of("WEB_DEV"), DATA_SCIENCE: of("DATA_SCIENCE") }, noTrack: of(null), partners: _count.partners };
  });
}

export type CohortPerson = { id: string; name: string; /** Their email. It tells two people with one name apart. */ email: string };
/** Why someone doesn't become an alum when the cohort is finished: they are one, they were dropped, they're a fellow in another cohort that's going on, or only an Admin may change their account. */
export type NotFinishing = "alum" | "dropped" | "other-cohort" | "admins-only";
export type CohortMember = CohortPerson & { publicId: string | null; track: TrackName | null; /** Not a fellow anymore. */ alum: boolean; notFinishing: NotFinishing | null; /** Only an Admin may take them out or drop them. */ adminsOnly: boolean; /** The day they were dropped, and by whom. */ dropped: { at: Date; by: string | null } | null; /** Their router keys, without the ones that a team owns. */ keys: number; /** The names of the teams whose keys are in their name. */ teamKeys: string[]; /** A drop leaves those on: they're also staff, a TA or an instructor now, or a fellow in another cohort. */ keepsKeys: boolean };
export type CohortPartner = CohortPerson & { /** Keys of this cohort's fellows on an account this partner owns, as far as our own record goes. */ keys: number };
export type CohortPage = {
  id: string;
  slug: string;
  name: string;
  season: SeasonName;
  year: number;
  startsOn: string | null;
  endsOn: string | null;
  when: CohortWhen;
  /** The last day has come. */
  canFinish: boolean;
  members: CohortMember[];
  /** Mentors and staff with a place in it. */
  others: { id: string; name: string; role: Role }[];
  partners: CohortPartner[];
  /** Only for whoever may add them. */
  addable: { people: CohortPerson[]; partners: CohortPerson[] };
};

const person = { select: { id: true, name: true, email: true, role: true, extraRoles: true, profile: { select: { publicId: true } }, routerKeys: { select: { team: { select: { name: true } } } } } } as const;
const called = ({ name, email }: { name: string; email: string }) => name.trim() || email;
const toPerson = ({ id, name, email }: { id: string; name: string; email: string }): CohortPerson => ({ id, name: called({ name, email }), email });
const byName = [{ name: "asc" as const }, { id: "asc" as const }];

export async function loadCohort(db: Db, who: Who, slug: string, now = new Date()): Promise<CohortPage | null> {
  const cohort = await db.cohort.findUnique({
    where: { slug },
    include: {
      memberships: { where: { user: { status: { not: "CLOSED" } } }, orderBy: { user: { name: "asc" } }, select: { role: true, track: true, droppedAt: true, droppedBy: { select: { name: true } }, user: person } },
      partners: { where: { user: hasRole("EPL_PARTNER") }, orderBy: { user: { name: "asc" } }, select: { user: { select: { id: true, name: true, email: true, ownsBackends: { select: { backend: true } } } } } },
    },
  });
  if (!cohort) return null;
  const manages = can(who, "cohorts.manage");
  const members = cohort.memberships.filter(({ role }) => PEOPLE.includes(role));
  const ids = members.map(({ user }) => user.id);
  const open = { status: "ACTIVE" as const };
  const [guarded, elsewhere, keepers, keys, people, partners] = await Promise.all([
    adminsOnly(db, ids, now),
    fellowsElsewhere(db, cohort.id, ids, now),
    keepKeysWithout(db, ids, cohort.id, now),
    db.backendKey.findMany({ where: { backend: { in: cohort.partners.flatMap(({ user }) => user.ownsBackends.map(({ backend }) => backend)) }, userId: { in: ids }, removedAt: null }, select: { backend: true } }),
    manages ? db.user.findMany({ where: { ...open, OR: [hasRole("FELLOW"), hasRole("ALUMNI"), hasRole("MENTOR")], cohortMemberships: { none: { cohortId: cohort.id } } }, orderBy: byName, select: { id: true, name: true, email: true } }) : [],
    manages ? db.user.findMany({ where: { ...open, ...hasRole("EPL_PARTNER"), partnerCohorts: { none: { cohortId: cohort.id } } }, orderBy: byName, select: { id: true, name: true, email: true } }) : [],
  ]);
  const admin = can(who, "staff.manage");
  return {
    id: cohort.id,
    slug: cohort.slug,
    name: cohort.name,
    season: cohort.season,
    year: cohort.year,
    startsOn: toDay(cohort.startsOn),
    endsOn: toDay(cohort.endsOn),
    when: whenOf(cohort, now),
    canFinish: lastDayCame(cohort, now),
    members: members.map(({ track, droppedAt, droppedBy, user }) => {
      const alum = !rolesOf(user).includes("FELLOW");
      const mine = !guarded.has(user.id) || admin;
      return { ...toPerson(user), publicId: user.profile?.publicId ?? null, track, alum, notFinishing: alum ? "alum" : droppedAt ? "dropped" : elsewhere.has(user.id) ? "other-cohort" : mine ? null : "admins-only", adminsOnly: !mine, dropped: droppedAt && { at: droppedAt, by: droppedBy && (droppedBy.name.trim() || "Staff") }, keys: user.routerKeys.filter(({ team }) => !team).length, teamKeys: [...new Set(user.routerKeys.flatMap(({ team }) => team?.name ?? []))], keepsKeys: keepers.has(user.id) };
    }),
    others: cohort.memberships.filter(({ role }) => !PEOPLE.includes(role) && role !== "EPL_PARTNER").map(({ role, user }) => ({ id: user.id, name: called(user), role })),
    partners: cohort.partners.map(({ user }) => ({ ...toPerson(user), keys: keys.filter(({ backend }) => user.ownsBackends.some((one) => one.backend === backend)).length })),
    addable: { people: people.map(toPerson), partners: partners.map(toPerson) },
  };
}

/** The ones who are a fellow in another cohort that's going on. */
async function fellowsElsewhere(db: Db | Tx, cohortId: string, userIds: readonly string[], now: Date): Promise<Set<string>> {
  const rows = await db.cohortMembership.findMany({ where: { userId: { in: [...userIds] }, cohortId: { not: cohortId }, ...activePlace(now) }, select: { userId: true } });
  return new Set(rows.map(({ userId }) => userId));
}

// --- Changes --------------------------------------------------------------------

/** Adds a cohort, or changes the name and the days of one. */
export async function saveCohort(db: Db, { actorId, now = new Date(), id, name, season, year, ...days }: By<CohortInput>): Promise<SaveCohortResult> {
  const data = { name, season, year, startsOn: toDate(days.startsOn), endsOn: toDate(days.endsOn) };
  return db.$transaction(async (tx): Promise<SaveCohortResult> => {
    const who = await lockFor(tx, ["cohorts.manage"], actorId, []);
    if (!who) return NOT_YOURS;
    const write = (action: string, cohortId: string, metadata: Prisma.InputJsonObject) => writeAudit(tx, { actorId, action, targetType: "cohort", targetId: cohortId, metadata: { cohortId, ...metadata } });
    const words = { name, startsOn: days.startsOn || null, endsOn: days.endsOn || null };
    if (id === null) {
      // lockFor lets one of these run at a time, so the address is still free below.
      const taken = await tx.cohort.findMany({ select: { slug: true } });
      const cohort = await tx.cohort.create({ data: { ...data, slug: slugFor({ season, year }, taken.map(({ slug }) => slug)) }, select: { id: true, slug: true } });
      await write("cohort.created", cohort.id, { to: words });
      return { ok: true, slug: cohort.slug };
    }
    await lockCohort(tx, id);
    const before = await tx.cohort.findUnique({ where: { id } });
    if (!before) return NO_COHORT;
    if (!isGoingOn(before, now) && isGoingOn(data, now) && !can(who, "staff.manage")) return REOPEN;
    await tx.cohort.update({ where: { id }, data });
    await write("cohort.changed", id, { from: { name: before.name, startsOn: toDay(before.startsOn), endsOn: toDay(before.endsOn) }, to: words });
    return { ok: true, slug: before.slug };
  });
}

/** Puts someone with an account in a cohort, or takes out someone who was added by mistake. */
export async function setMember(db: Db, { actorId, now = new Date(), cohortId, userId, member }: By<z.infer<typeof memberSchema>>): Promise<CohortResult> {
  return db.$transaction(async (tx): Promise<CohortResult> => {
    const who = await lockFor(tx, ["cohorts.manage"], actorId, [userId]);
    if (!who) return NOT_YOURS;
    await lockCohort(tx, cohortId);
    if (!(await tx.cohort.findUnique({ where: { id: cohortId }, select: { id: true } }))) return NO_COHORT;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { status: true, role: true, extraRoles: true } });
    if (!user || user.status === "CLOSED") return NO_ACCOUNT;
    if (!can(who, "staff.manage") && (await adminsOnly(tx, [userId], now)).has(userId)) return no(403, ONLY_ADMINS);
    const place = await tx.cohortMembership.findUnique({ where: { userId_cohortId: { userId, cohortId } }, select: { id: true, role: true, track: true, droppedAt: true } });
    if (member === (place !== null)) return CHANGED;
    const write = (action: string, metadata: Prisma.InputJsonObject) => writeAudit(tx, { actorId, action, targetType: "user", targetId: userId, metadata: { cohortId, ...metadata } });
    if (place) {
      // Without their place nothing would say anymore that they were dropped.
      if (place.droppedAt) return no(409, "They were dropped. Undo that first, if they were added by mistake.");
      const section = await tx.sectionMember.findFirst({ where: { userId, section: { cohortId } }, select: { section: { select: { name: true } } } });
      if (section) return no(409, `They're in the class ${section.section.name} of this cohort. Take them out of the class first.`);
      const team = await tx.teamMember.findFirst({ where: { userId, leftAt: null, team: { cohortId } }, select: { team: { select: { name: true } } } });
      if (team) return no(409, `They're on the team ${team.team.name} of this cohort. Take them off the team first.`);
      await tx.cohortMembership.delete({ where: { id: place.id } });
      await write("cohort.member_removed", { role: place.role, track: place.track });
      return { ok: true };
    }
    const roles = rolesOf(user);
    const role = (["FELLOW", "ALUMNI", "MENTOR"] as const).find((each) => roles.includes(each));
    if (!role) return no(409, "Only fellows, alumni and mentors can be in a cohort. Give them that role first, on the People page.");
    await tx.cohortMembership.create({ data: { userId, cohortId, role } });
    await write("cohort.member_added", { role });
    return { ok: true };
  });
}

/** Moves people of a cohort into a track, out of one, or from one to the other. */
export async function setTrack(db: Db, { actorId, cohortId, userIds: asked, from, to }: By<z.infer<typeof trackSchema>>): Promise<CohortResult> {
  const userIds = [...new Set(asked)];
  return db.$transaction(async (tx): Promise<CohortResult> => {
    const who = await lockFor(tx, TRACK_FELLOWS, actorId, userIds);
    if (!who) return NOT_YOURS;
    if (!mayMoveTrack(who, from, to)) return no(403, OTHER_TRACK);
    // All of them or none, as the page showed them.
    const { count } = await tx.cohortMembership.updateMany({ where: { cohortId, userId: { in: userIds }, role: { in: PEOPLE }, track: from, droppedAt: null, user: { status: { not: "CLOSED" } } }, data: { track: to } });
    if (count !== userIds.length) throw new Undo(CHANGED);
    await writeAudits(tx, userIds.map((userId) => ({ actorId, action: "cohort.track_changed", targetType: "user", targetId: userId, metadata: { cohortId, from, to } })));
    return { ok: true };
  }).catch(orUndone);
}

/** Says that an EPL partner works with a cohort, or doesn't anymore. No key changes with it. */
export async function setPartner(db: Db, { actorId, cohortId, userId, partner }: By<z.infer<typeof partnerSchema>>): Promise<CohortResult> {
  return db.$transaction(async (tx): Promise<CohortResult> => {
    if (!(await lockFor(tx, ["cohorts.manage"], actorId, [userId]))) return NOT_YOURS;
    if (!(await tx.cohort.findUnique({ where: { id: cohortId }, select: { id: true } }))) return NO_COHORT;
    if (partner && !(await tx.user.findFirst({ where: { id: userId, status: "ACTIVE", ...hasRole("EPL_PARTNER") }, select: { id: true } }))) return no(409, "Only someone with the EPL Partner role and an open account can be a partner here.");
    const { count } = partner ? await tx.partnerCohort.createMany({ data: [{ userId, cohortId }], skipDuplicates: true }) : await tx.partnerCohort.deleteMany({ where: { userId, cohortId } });
    if (count === 0) return CHANGED;
    await writeAudit(tx, { actorId, action: partner ? "cohort.partner_added" : "cohort.partner_removed", targetType: "user", targetId: userId, metadata: { cohortId } });
    return { ok: true };
  });
}

/** Makes these fellows alumni, once the cohort's last day has come. They keep their place and track in it. No key changes. */
export async function finishCohort(db: Db, { actorId, now = new Date(), cohortId, userIds: asked }: By<z.infer<typeof finishSchema>>): Promise<CohortResult> {
  const userIds = [...new Set(asked)];
  return db.$transaction(
    async (tx): Promise<CohortResult> => {
      const who = await lockFor(tx, ["cohorts.manage"], actorId, userIds);
      if (!who) return NOT_YOURS;
      await lockCohort(tx, cohortId);
      const cohort = await tx.cohort.findUnique({ where: { id: cohortId }, select: { endsOn: true } });
      if (!cohort) return NO_COHORT;
      if (!lastDayCame(cohort, now)) return no(409, "This cohort isn't over yet. Its last day has to come first.");
      const [people, guarded, elsewhere] = await Promise.all([
        tx.user.findMany({ where: { id: { in: userIds }, status: { not: "CLOSED" }, ...hasRole("FELLOW"), cohortMemberships: { some: { cohortId, role: "FELLOW", droppedAt: null } } }, select: { id: true, role: true, extraRoles: true } }),
        can(who, "staff.manage") ? new Set<string>() : adminsOnly(tx, userIds, now),
        fellowsElsewhere(tx, cohortId, userIds, now),
      ]);
      if (people.length !== userIds.length || elsewhere.size > 0) return CHANGED;
      if (guarded.size > 0) return no(403, "Only an Admin can change some of these accounts. Reload the page and try again.");
      const changes = people.map((user) => {
        const from = rolesOf(user);
        return { userId: user.id, from, to: [...new Set(from.map((role): Role => (role === "FELLOW" ? "ALUMNI" : role)))] };
      });
      await writeRoles(tx, { actorId, source: "cohort", changes });
      await writeAudit(tx, { actorId, action: "cohort.finished", targetType: "cohort", targetId: cohortId, metadata: { cohortId, people: people.length } });
      return { ok: true };
    },
    { timeout: 20_000 },
  );
}

/** Thrown inside a transaction to take back what it wrote, and answer with this. */
class Undo extends Error {
  constructor(readonly result: Extract<CohortResult, { ok: false }>) {
    super(result.message);
  }
}
const orUndone = (error: unknown) => {
  if (error instanceof Undo) return error.result;
  throw error;
};
