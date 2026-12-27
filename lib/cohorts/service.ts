// Reads and changes cohorts for staff's pages. Whoever has `cohorts.manage` says who is in one, and the staff
// of a track say who's in the track. Every change has its audit entry in the same transaction.
// Server only. The routes check that it's staff, and each change here looks again.

import type { z } from "zod";

import type { Prisma } from "../../generated/prisma/client";
import { lockFor, NOT_STAFF_NOW } from "../admin/roles";
import { adminsOnly, mayMoveTrack, ONLY_ADMINS, OTHER_TRACK, TRACK_FELLOWS } from "../admin/scope";
import type { Db } from "../auth/store";
import { endTeamLinks } from "./partners";
import { isGoingOn, isoDay, lastDayCame } from "../going-on";
import { can, type TrackName, type Who } from "../permissions";
import { isPast, PLACE_TRACKS, runningTerm, TERMS, termToShow, trackIn, type TermName } from "../semesters";
import { hasRole, rolesOf, type Role } from "../roles";
import { activePlace, keepKeysWithout } from "./dropped";
import { semesterSlugs, slugFor, type CohortInput, type CohortWhen, type memberSchema, type partnerSchema, type trackSchema } from "./cohorts";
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
const ADMINS_PLACE_STAFF = "Only an Admin can put staff in a cohort or take them out.";
const REOPEN = no(403, "This cohort is over. Only an Admin can open it again, because its TAs and instructors get their classes back.");
const BACK_TO_FALL = no(403, "Spring has started. Only an Admin can move its first day to later, because the TAs and instructors of fall get their classes back.");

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
export const PEOPLE: Role[] = ["FELLOW", "ALUMNI"];
/** By their first day. One without days yet comes last. */
export const NEWEST = [{ startsOn: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }] satisfies Prisma.CohortOrderByWithRelationInput[];
const inIt = { role: { in: PEOPLE }, droppedAt: null, user: { status: { not: "CLOSED" as const } } };

export type CohortRow = { slug: string; name: string; startsOn: string | null; endsOn: string | null; when: CohortWhen; people: number; /** The semester that `tracks` and `noTrack` are about: the one that's running. */ term: TermName; tracks: Record<TrackName, number>; noTrack: number; partners: number };

export async function listCohorts(db: Db, now = new Date()): Promise<CohortRow[]> {
  const [cohorts, counts, tracks] = await Promise.all([
    db.cohort.findMany({ orderBy: NEWEST, select: { id: true, slug: true, name: true, startsOn: true, endsOn: true, semesters: { select: { id: true, term: true, startsOn: true } }, _count: { select: { partners: true } } } }),
    db.cohortMembership.groupBy({ by: ["cohortId"], where: inIt, _count: { _all: true } }),
    db.semesterTrack.groupBy({ by: ["semesterId", "track"], where: { membership: inIt }, _count: { _all: true } }),
  ]);
  return cohorts.map(({ id, slug, name, startsOn, endsOn, semesters, _count }) => {
    const people = counts.find(({ cohortId }) => cohortId === id)?._count._all ?? 0;
    const term = termToShow(semesters, now);
    const semester = semesters.find((one) => one.term === term);
    const of = (track: TrackName) => tracks.find((row) => row.semesterId === semester?.id && row.track === track)?._count._all ?? 0;
    return { slug, name, startsOn: toDay(startsOn), endsOn: toDay(endsOn), when: whenOf({ startsOn, endsOn }, now), people, term, tracks: { WEB_DEV: of("WEB_DEV"), DATA_SCIENCE: of("DATA_SCIENCE") }, noTrack: people - of("WEB_DEV") - of("DATA_SCIENCE"), partners: _count.partners };
  });
}

export type CohortPerson = { id: string; name: string; /** Their email. It tells two people with one name apart. */ email: string };
/** Why someone doesn't become an alum when the cohort is finished: they are one, they were dropped, they're a fellow in another cohort that's going on, or only an Admin may change their account. */
export type NotFinishing = "alum" | "dropped" | "other-cohort" | "admins-only";
export type CohortMember = CohortPerson & { publicId: string | null; /** In each semester. */ tracks: Record<TermName, TrackName | null>; /** Not a fellow anymore. */ alum: boolean; notFinishing: NotFinishing | null; /** Only an Admin may take them out or drop them. */ adminsOnly: boolean; /** The day they were dropped, and by whom. */ dropped: { at: Date; by: string | null } | null; /** Their router keys. A team's aren't theirs. */ keys: number; /** A drop leaves those on: they're also staff, a TA or an instructor now, or a fellow in another cohort. */ keepsKeys: boolean };
export type CohortOther = CohortPerson & { role: "MENTOR" | "STAFF"; /** May be taken out by whoever looks. */ removable: boolean };
export type CohortPartner = CohortPerson & { /** Keys of this cohort's fellows and teams on an account this partner owns, as far as our own record goes. */ keys: number };
export type CohortSemester = { term: TermName; startsOn: string | null; endsOn: string | null; /** The next one has started. */ past: boolean };
export type CohortPage = {
  id: string;
  slug: string;
  name: string;
  startsOn: string | null;
  endsOn: string | null;
  /** Fall first. */
  semesters: CohortSemester[];
  /** The one that's running, or null when none has a first day. */
  running: TermName | null;
  when: CohortWhen;
  /** The last day has come. */
  canFinish: boolean;
  members: CohortMember[];
  /** Mentors and staff with a place in it. */
  others: CohortOther[];
  partners: CohortPartner[];
  /** Only for whoever may add them. */
  addable: { people: CohortPerson[]; partners: CohortPerson[]; mentors: CohortPerson[]; staff: CohortPerson[] };
};

const person = { select: { id: true, name: true, email: true, role: true, extraRoles: true, profile: { select: { publicId: true } }, _count: { select: { routerKeys: true } } } } as const;
const called = ({ name, email }: { name: string; email: string }) => name.trim() || email;
const toPerson = ({ id, name, email }: { id: string; name: string; email: string }): CohortPerson => ({ id, name: called({ name, email }), email });
const byName = [{ name: "asc" as const }, { id: "asc" as const }];
const ROLES_SHOWN: Record<"members" | "partners" | "others", Role[]> = { members: PEOPLE, others: ["MENTOR", "STAFF"], partners: [] };

/** The people that one page of a cohort is about. The others aren't loaded, and their lists are empty. */
export type CohortShows = "members" | "partners" | "others";

export async function loadCohort(db: Db, who: Who, slug: string, { shows, now = new Date() }: { shows: CohortShows; now?: Date }): Promise<CohortPage | null> {
  const cohort = await db.cohort.findUnique({
    where: { slug },
    include: {
      semesters: { select: { term: true, startsOn: true, endsOn: true } },
      memberships: { where: { role: { in: ROLES_SHOWN[shows] }, user: { status: { not: "CLOSED" } } }, orderBy: { user: { name: "asc" } }, select: { role: true, tracks: PLACE_TRACKS.tracks, droppedAt: true, droppedBy: { select: { name: true } }, user: person } },
      partners: { where: shows === "partners" ? { user: hasRole("EPL_PARTNER") } : { userId: { in: [] } }, orderBy: { user: { name: "asc" } }, select: { user: { select: { id: true, name: true, email: true, ownsBackends: { select: { backend: true } } } } } },
    },
  });
  if (!cohort) return null;
  const manages = can(who, "cohorts.manage");
  const admin = can(who, "staff.manage");
  const members = cohort.memberships.filter(({ role }) => PEOPLE.includes(role));
  const others = cohort.memberships.flatMap(({ role, user }) => (role === "MENTOR" || role === "STAFF" ? [{ role, user }] : []));
  const ids = [...members, ...others].map(({ user }) => user.id);
  const adds = (what: CohortShows) => manages && shows === what;
  const open = { status: "ACTIVE" as const };
  const outside = { ...open, cohortMemberships: { none: { cohortId: cohort.id } } };
  const pick = { orderBy: byName, select: { id: true, name: true, email: true } };
  const [guarded, elsewhere, keepers, keys, people, partners, mentors, staff] = await Promise.all([
    adminsOnly(db, ids, now),
    fellowsElsewhere(db, cohort.id, ids, now),
    keepKeysWithout(db, ids, cohort.id, now),
    db.backendKey.findMany({ where: { backend: { in: cohort.partners.flatMap(({ user }) => user.ownsBackends.map(({ backend }) => backend)) }, OR: [{ user: { status: { not: "CLOSED" }, cohortMemberships: { some: { cohortId: cohort.id } } } }, { team: { cohortId: cohort.id } }], removedAt: null }, select: { backend: true } }),
    adds("members") ? db.user.findMany({ where: { ...outside, OR: [hasRole("FELLOW"), hasRole("ALUMNI")] }, ...pick }) : [],
    adds("partners") ? db.user.findMany({ where: { ...open, ...hasRole("EPL_PARTNER"), partnerCohorts: { none: { cohortId: cohort.id } } }, ...pick }) : [],
    adds("others") ? db.user.findMany({ where: { ...outside, ...hasRole("MENTOR") }, ...pick }) : [],
    adds("others") && admin ? db.user.findMany({ where: { ...outside, ...hasRole("STAFF") }, ...pick }) : [],
  ]);
  const { semesters } = cohort;
  return {
    id: cohort.id,
    slug: cohort.slug,
    name: cohort.name,
    startsOn: toDay(cohort.startsOn),
    endsOn: toDay(cohort.endsOn),
    semesters: TERMS.map((term) => {
      const one = semesters.find((semester) => semester.term === term);
      return { term, startsOn: toDay(one?.startsOn ?? null), endsOn: toDay(one?.endsOn ?? null), past: isPast(term, semesters, now) };
    }),
    running: runningTerm(semesters, now),
    when: whenOf(cohort, now),
    canFinish: lastDayCame(cohort, now),
    members: members.map(({ tracks, droppedAt, droppedBy, user }) => {
      const alum = !rolesOf(user).includes("FELLOW");
      const mine = !guarded.has(user.id) || admin;
      return { ...toPerson(user), publicId: user.profile?.publicId ?? null, tracks: { FALL: trackIn({ tracks }, "FALL"), SPRING: trackIn({ tracks }, "SPRING") }, alum, notFinishing: alum ? "alum" : droppedAt ? "dropped" : elsewhere.has(user.id) ? "other-cohort" : mine ? null : "admins-only", adminsOnly: !mine, dropped: droppedAt && { at: droppedAt, by: droppedBy && (droppedBy.name.trim() || "Staff") }, keys: user._count.routerKeys, keepsKeys: keepers.has(user.id) };
    }),
    others: others.map(({ role, user }) => ({ ...toPerson(user), role, removable: manages && mayPlace(role, admin, guarded.has(user.id)) })),
    partners: cohort.partners.map(({ user }) => ({ ...toPerson(user), keys: keys.filter(({ backend }) => user.ownsBackends.some((one) => one.backend === backend)).length })),
    addable: { people: people.map(toPerson), partners: partners.map(toPerson), mentors: mentors.map(toPerson), staff: staff.map(toPerson) },
  };
}

/** Whether someone who manages cohorts may put a person in one, or take them out: an Admin anyone, and the others no staff. */
const mayPlace = (role: Role, admin: boolean, guarded: boolean) => admin || (role !== "STAFF" && !guarded);

/** The ones who are a fellow in another cohort that's going on. */
export async function fellowsElsewhere(db: Db | Tx, cohortId: string, userIds: readonly string[], now: Date): Promise<Set<string>> {
  const rows = await db.cohortMembership.findMany({ where: { userId: { in: [...userIds] }, cohortId: { not: cohortId }, ...activePlace(now) }, select: { userId: true } });
  return new Set(rows.map(({ userId }) => userId));
}

// --- Changes --------------------------------------------------------------------

const wordsOf = (name: string, semesters: readonly { term: TermName; startsOn: Date | null; endsOn: Date | null }[]) => ({
  name,
  ...Object.fromEntries(TERMS.map((term) => [term.toLowerCase(), { startsOn: toDay(semesters.find((one) => one.term === term)?.startsOn ?? null), endsOn: toDay(semesters.find((one) => one.term === term)?.endsOn ?? null) }])),
});

/** Adds a cohort with its two semesters, or changes the name and the days of one. */
export async function saveCohort(db: Db, { actorId, now = new Date(), id, name, ...days }: By<CohortInput>): Promise<SaveCohortResult> {
  const semesters = [
    { term: "FALL" as const, startsOn: toDate(days.fallStartsOn), endsOn: toDate(days.fallEndsOn) },
    { term: "SPRING" as const, startsOn: toDate(days.springStartsOn), endsOn: toDate(days.springEndsOn) },
  ];
  const [fall, spring] = semesters as [(typeof semesters)[number], (typeof semesters)[number]];
  // The cohort's own days come from these, for everything that asks whether it's going on. It ends with spring.
  const data = { name, startsOn: fall.startsOn ?? spring.startsOn, endsOn: spring.endsOn };
  return db.$transaction(async (tx): Promise<SaveCohortResult> => {
    const who = await lockFor(tx, ["cohorts.manage"], actorId, []);
    if (!who) return NOT_YOURS;
    const write = (action: string, cohortId: string, metadata: Prisma.InputJsonObject) => writeAudit(tx, { actorId, action, targetType: "cohort", targetId: cohortId, metadata: { cohortId, ...metadata } });
    if (id === null) {
      // lockFor lets one of these run at a time, so the addresses are still free below.
      const [cohorts, taken] = [await tx.cohort.findMany({ select: { slug: true } }), await tx.semester.findMany({ select: { slug: true } })];
      const slug = slugFor(name, { cohorts: cohorts.map((one) => one.slug), semesters: taken.map((one) => one.slug) });
      const cohort = await tx.cohort.create({ data: { ...data, slug, semesters: { create: semesterSlugs(slug).map((one) => ({ ...one, ...semesters.find(({ term }) => term === one.term) })) } }, select: { id: true } });
      await write("cohort.created", cohort.id, { to: wordsOf(name, semesters) });
      return { ok: true, slug };
    }
    await lockCohort(tx, id);
    const before = await tx.cohort.findUnique({ where: { id }, include: { semesters: true } });
    if (!before) return NO_COHORT;
    if (!can(who, "staff.manage")) {
      if (!isGoingOn(before, now) && isGoingOn(data, now)) return REOPEN;
      if (isPast("FALL", before.semesters, now) && !isPast("FALL", semesters, now)) return BACK_TO_FALL;
    }
    await tx.cohort.update({ where: { id }, data });
    for (const { term, ...theirs } of semesters) await tx.semester.update({ where: { cohortId_term: { cohortId: id, term } }, data: theirs });
    await write("cohort.changed", id, { from: wordsOf(before.name, before.semesters), to: wordsOf(name, semesters) });
    return { ok: true, slug: before.slug };
  });
}

/** Puts someone with an account in a cohort, or takes out someone who was added by mistake. */
export async function setMember(db: Db, { actorId, now = new Date(), cohortId, userId, as, member }: By<z.infer<typeof memberSchema>>): Promise<CohortResult> {
  return db.$transaction(async (tx): Promise<CohortResult> => {
    const who = await lockFor(tx, ["cohorts.manage"], actorId, [userId]);
    if (!who) return NOT_YOURS;
    await lockCohort(tx, cohortId);
    if (!(await tx.cohort.findUnique({ where: { id: cohortId }, select: { id: true } }))) return NO_COHORT;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { status: true, role: true, extraRoles: true } });
    if (!user || user.status === "CLOSED") return NO_ACCOUNT;
    const place = await tx.cohortMembership.findUnique({ where: { userId_cohortId: { userId, cohortId } }, select: { id: true, role: true, tracks: PLACE_TRACKS.tracks, droppedAt: true } });
    // The page said what they are in it, so nobody takes out a fellow thinking it's a mentor.
    if (member === (place !== null) || (place && as !== (place.role === "MENTOR" || place.role === "STAFF" ? place.role : "MEMBER"))) return CHANGED;
    if (!mayPlace(place?.role ?? (as === "MEMBER" ? "FELLOW" : as), can(who, "staff.manage"), (await adminsOnly(tx, [userId], now)).has(userId))) return no(403, as === "STAFF" ? ADMINS_PLACE_STAFF : ONLY_ADMINS);
    const write = (action: string, metadata: Prisma.InputJsonObject) => writeAudit(tx, { actorId, action, targetType: "user", targetId: userId, metadata: { cohortId, ...metadata } });
    if (place) {
      // Without their place nothing would say anymore that they were dropped.
      if (place.droppedAt) return no(409, "They were dropped. Undo that first, if they were added by mistake.");
      const section = await tx.sectionMember.findFirst({ where: { userId, section: { cohortId } }, select: { section: { select: { name: true } } } });
      if (section) return no(409, `They're in the class ${section.section.name} of this cohort. Take them out of the class first.`);
      const team = await tx.teamMember.findFirst({ where: { userId, leftAt: null, team: { cohortId } }, select: { team: { select: { name: true } } } });
      if (team) return no(409, `They're on the team ${team.team.name} of this cohort. Take them off the team first.`);
      await tx.cohortMembership.delete({ where: { id: place.id } });
      await write("cohort.member_removed", { role: place.role, ...(PEOPLE.includes(place.role) ? { fall: trackIn(place, "FALL"), spring: trackIn(place, "SPRING") } : {}) });
      return { ok: true };
    }
    const roles = rolesOf(user);
    const role = (as === "MEMBER" ? PEOPLE : [as]).find((each) => roles.includes(each));
    if (!role) return no(409, `They aren't ${{ MEMBER: "a fellow or an alum", MENTOR: "a mentor", STAFF: "on staff" }[as]}. Give them that role first, on the People page.`);
    await tx.cohortMembership.create({ data: { userId, cohortId, role } });
    await write("cohort.member_added", { role });
    return { ok: true };
  });
}

/** Moves people of a cohort into a track of one semester, out of it, or from one to the other. Their other semester stays as it is. */
export async function setTrack(db: Db, { actorId, cohortId, term, userIds: asked, from, to, note }: By<z.infer<typeof trackSchema>>): Promise<CohortResult> {
  const userIds = [...new Set(asked)];
  return db.$transaction(async (tx): Promise<CohortResult> => {
    const who = await lockFor(tx, TRACK_FELLOWS, actorId, userIds);
    if (!who) return NOT_YOURS;
    if (!mayMoveTrack(who, from, to)) return no(403, OTHER_TRACK);
    await lockCohort(tx, cohortId);
    const semester = await tx.semester.findUnique({ where: { cohortId_term: { cohortId, term } }, select: { id: true } });
    if (!semester) return NO_COHORT;
    // All of them or none, as the page showed them.
    const semesterId = semester.id;
    const places = await tx.cohortMembership.findMany({ where: { cohortId, userId: { in: userIds }, role: { in: PEOPLE }, tracks: from === null ? { none: { semesterId } } : { some: { semesterId, track: from } }, droppedAt: null, user: { status: { not: "CLOSED" } } }, select: { id: true } });
    if (places.length !== userIds.length) return CHANGED;
    await tx.semesterTrack.deleteMany({ where: { semesterId, membershipId: { in: places.map(({ id }) => id) } } });
    if (to !== null) await tx.semesterTrack.createMany({ data: places.map(({ id: membershipId }) => ({ membershipId, semesterId, track: to })) });
    await writeAudits(tx, userIds.map((userId) => ({ actorId, action: "cohort.track_changed", targetType: "user", targetId: userId, metadata: { cohortId, term, from, to }, note })));
    return { ok: true };
  });
}

/** Says that an EPL partner works with a cohort, or doesn't anymore. No key changes with it. */
export async function setPartner(db: Db, { actorId, cohortId, userId, partner }: By<z.infer<typeof partnerSchema>>): Promise<CohortResult> {
  return db.$transaction(async (tx): Promise<CohortResult> => {
    if (!(await lockFor(tx, ["cohorts.manage"], actorId, [userId]))) return NOT_YOURS;
    if (!(await tx.cohort.findUnique({ where: { id: cohortId }, select: { id: true } }))) return NO_COHORT;
    if (partner && !(await tx.user.findFirst({ where: { id: userId, status: "ACTIVE", ...hasRole("EPL_PARTNER") }, select: { id: true } }))) return no(409, "Only someone with the EPL Partner role and an open account can be a partner here.");
    if (!partner) await endTeamLinks(tx, actorId, { userId, cohortId });
    const { count } = partner ? await tx.partnerCohort.createMany({ data: [{ userId, cohortId }], skipDuplicates: true }) : await tx.partnerCohort.deleteMany({ where: { userId, cohortId } });
    if (count === 0) return CHANGED;
    await writeAudit(tx, { actorId, action: partner ? "cohort.partner_added" : "cohort.partner_removed", targetType: "user", targetId: userId, metadata: { cohortId } });
    return { ok: true };
  });
}
