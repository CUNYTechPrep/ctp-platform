// Giving badges and taking them away. The route checks that it's staff who asks.

import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { isGoingOn } from "../going-on";
import { PLACE_TRACKS, semesterNow, trackGroups, tracksOf } from "../semesters";
import { managesFellow, managesTeams, type Manager } from "../admin/managers";
import { fellowPlaces } from "../admin/scope";
import { TRACK_LABELS } from "../permissions";
import { hasRole, rolesOf } from "../roles";
import { badgesFrom, goesFor, isOnLadder, levelLabel, LEVELS, ROLE_BADGES, type BadgeChange } from "./badges";
import { writeAudit } from "../admin/write-audit";
import { NO_NAME } from "../profiles/name";
import { loadWeeks } from "../homework/fellow";
import { countGivenAtOnce, slugsWithANo } from "../homework/late-joiner";
import { oldWork, weeksToPick, type LateJoiner } from "../homework/old-work";
import { loadEntrySemesters, loadStandings, type EntrySemester, type Standings } from "./advocacy";
import type { BadgeFilters } from "./filters";
import { kudosBySprint, type SprintKudos } from "./evidence";
import { countEntries } from "./standing";
import { toWeekClasses, type WeekClass } from "../attendance/marks";
import { loadOwnClasses } from "../attendance/service";
import { loadStandups, type SprintStandups } from "../standup/service";
import { sprintOf } from "../team-badges/board";
import { loadNotesSince, type NoteAboutTheirTeam, type Reader } from "../team-notes/service";
import { loadRoleResults, toDecide, type RoleResult } from "../team-badges/role-badges";
import { TEAM_BADGES } from "../team-badges/sets";
import { showsNext, towardNext, unreadParts, type Unread } from "./toward";
import { checkIns } from "./check-in";
import { usesLadder } from "./ladder";
import { draftNote, northStarNow, type NoteToWrite, type PromotionNote } from "./promotion-note";
import { loadNotes } from "./promotion-notes";
import { sprintsOver } from "./ready";
import { toWeekCounts, type WeekCount } from "./weeks";

export const BADGES_PAGE_SIZE = 50;

const BADGE_SELECT = { kind: true, level: true, levelAt: true } as const;

export type ChangeResult = { ok: true } | { ok: false; status: 404 | 409; message: string };

export const CHANGED_MEANWHILE = "Their badges changed since you opened this page. It shows the latest now, so look again.";

/** Makes one change and writes it to the audit log, or does neither. */
export async function changeBadge(db: Db, { actorId, userId, change, note, forRole }: { actorId: string; userId: string; change: BadgeChange; note?: string; /** The sprint that a role badge is for (role-decision.ts). */ forRole?: { teamId: string; team: string; sprint: number; /** Everything that the role asks for held. */ met: boolean } }): Promise<ChangeResult> {
  return db.$transaction(async (tx): Promise<ChangeResult> => {
    // Two people can press the button at once. The second waits here, and then sees what the first did.
    // The audit row needs the actor's row too, so both are locked, in the order lib/admin/roles.ts does it.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ANY(${[actorId, userId]}) ORDER BY id FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true, extraRoles: true, status: true, badges: { select: BADGE_SELECT } } });
    if (!user) return { ok: false, status: 404, message: "There's no such account." };

    if (user.status === "CLOSED") return { ok: false, status: 409, message: "This account is closed." };
    const now = badgesFrom(user.badges);
    const gives = change.kind === "LEVEL" ? change.to > change.from : change.give;
    if (gives && !rolesOf(user).includes("FELLOW")) return { ok: false, status: 409, message: "Only fellows can be given a badge." };
    if (change.kind === "LEVEL" ? now.level !== change.from : now.roles.includes(change.kind) === change.give) return { ok: false, status: 409, message: CHANGED_MEANWHILE };
    // Down can be more than one, for a mistake.
    if (change.kind === "LEVEL" && change.to > goesFor(change.from)) return { ok: false, status: 409, message: "Levels go up one at a time." };

    const { kind } = change;
    if (forRole) {
      const { count } = await tx.teamRole.updateMany({ where: { teamId: forRole.teamId, sprint: forRole.sprint, role: kind, userId, earnedAt: null }, data: { earnedAt: new Date(), declinedAt: null } });
      if (count === 0) return { ok: false, status: 409, message: CHANGED_MEANWHILE };
    }
    const level = change.kind === "LEVEL" ? change.to : null;
    const levelAt = level !== null && gives ? new Date() : null;
    if (level === null && !gives) {
      await tx.badge.deleteMany({ where: { userId, kind } });
      // The sprint it was for doesn't say that it's given anymore, and it isn't on the list to give again.
      await tx.teamRole.updateMany({ where: { userId, role: kind, earnedAt: { not: null } }, data: { earnedAt: null, declinedAt: new Date() } });
    } else if (level === 1) {
      // Going up or down a level leaves their switch as it is. FE1 has a row only while it's shown.
      await tx.badge.deleteMany({ where: { userId, kind, shown: false } });
      await tx.badge.updateMany({ where: { userId, kind }, data: { level, levelAt } });
    } else await tx.badge.upsert({ where: { userId_kind: { userId, kind } }, update: { level, levelAt }, create: { userId, kind, level, levelAt } });

    await writeAudit(tx, {
      actorId,
      action: gives ? "badge.given" : "badge.taken_away",
      targetType: "user",
      targetId: userId,
      metadata: change.kind === "LEVEL" ? { badge: kind, from: levelLabel(change.from), to: levelLabel(change.to) } : { badge: kind, ...(forRole && { team: forRole.team, sprint: forRole.sprint, met: forRole.met }) },
      note,
    });
    return { ok: true };
  });
}

/** Shows someone's own badge on their profile, or hides it. False when they don't have it, or not anymore. */
export async function setBadgeShown(db: Db, { userId, badge, shown }: { userId: string; badge: string; shown: boolean }): Promise<boolean> {
  const level = LEVELS.find((each) => levelLabel(each) === badge);
  const role = ROLE_BADGES.find((each) => each === badge);
  if (!level && !role) return false;
  if (level === 1) return showFirstLevel(db, userId, shown);
  const { count } = await db.badge.updateMany({ where: { userId, ...(role ? { kind: role } : { kind: "LEVEL", level }) }, data: { shown } });
  return count === 1;
}

/** Nobody gives FE1, so showing it makes the row and hiding it takes the row away. False when they aren't on the ladder, or are past FE1. */
async function showFirstLevel(db: Db, userId: string, shown: boolean): Promise<boolean> {
  return db.$transaction(async (tx) => {
    // As in changeBadge, so a level that staff give right now isn't lost.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true, extraRoles: true, cohortMemberships: { select: { role: true } }, badges: { select: BADGE_SELECT } } });
    if (!user || badgesFrom(user.badges).level !== 1) return false;
    // Someone who lost the Fellow role while it was shown can still hide it.
    const has = user.badges.some(({ kind }) => kind === "LEVEL");
    if (!has && !isOnLadder(rolesOf(user), user.cohortMemberships.map(({ role }) => role))) return false;
    await tx.badge.deleteMany({ where: { userId, kind: "LEVEL" } });
    if (shown) await tx.badge.create({ data: { userId, kind: "LEVEL", level: 1, shown } });
    return true;
  });
}

/** Who asks, and for which list. `taught` is for only the fellows they manage as an instructor. */
export type Asking = { filters?: Partial<BadgeFilters>; now?: Date; manager: Manager; taught?: boolean; /** The same person, for the notes about teams. */ reader?: Reader };

/** Every fellow, and whoever still has a badge from when they were one. */
const holders = (manager: Manager, taught: boolean) =>
  ({
    OR: [{ ...hasRole("FELLOW"), status: "ACTIVE" }, { badges: { some: { OR: [{ level: null }, { level: { gt: 1 } }] } } }],
    AND: taught ? [{ cohortMemberships: { some: { role: "FELLOW", droppedAt: null, OR: manager.teaches.map(({ cohortId, semesterId, track }) => ({ cohortId, tracks: { some: { semesterId, track } } })) } } }] : [],
  }) satisfies Prisma.UserWhereInput;

/** Where everyone is, and the role badges to decide about when the list was asked for those. */
type Now = Standings & { roles: Map<string, RoleResult[]>; /** Who has a North Star in their newest note, when the list was asked for the ones without. */ stars: Set<string> };
async function loadNow(db: Db, { manager, filters }: Asking, now: Date, review: boolean | undefined): Promise<Now> {
  const [standings, results, noted] = await Promise.all([loadStandings(db, manager, now, review), filters?.role ? loadRoleResults(db, { team: { semester: semesterNow(now) } }, now) : [], filters?.noStar ? db.promotionNote.findMany({ where: { semester: semesterNow(now) }, orderBy: { sentAt: "desc" }, distinct: ["userId"], select: { userId: true, northStar: true } }) : []]);
  const waiting = results.filter((one) => toDecide(one) && managesTeams(manager, one) && (filters?.role === "ANY" || filters?.role === one.role));
  // Someone who moved to another track is for the staff of that one, as when the badge is given.
  const people = waiting.length === 0 ? [] : await db.user.findMany({ where: { id: { in: waiting.map(({ userId }) => userId) } }, select: { id: true, cohortMemberships: { ...fellowPlaces(now), select: { ...fellowPlaces(now).select, cohortId: true } } } });
  const mine = new Set(people.filter(({ cohortMemberships }) => managesFellow(manager, cohortMemberships, now)).map(({ id }) => id));
  const wanted = waiting.filter(({ userId }) => mine.has(userId));
  const roles = new Map<string, RoleResult[]>();
  for (const one of wanted) roles.set(one.userId, [...(roles.get(one.userId) ?? []), one]);
  return { ...standings, roles, stars: new Set(noted.filter(({ northStar }) => northStar !== null).map(({ userId }) => userId)) };
}

function filtered({ filters: { q, section, missing, ready, shown, check, noStar, role } = {}, manager, taught = false }: Asking, standings: Now, now: Date): Prisma.UserWhereInput {
  const inSection = [...standings.of].filter(([id, one]) => (!section || one.section.id === section) && (!missing || countEntries(one.weeks, now).missing > 0) && (!ready || one.ready) && (!shown || (one.toward !== null && showsNext(one.toward))) && (!check || one.checkIns.length > 0) && (!noStar || (usesLadder(one.place.track) && !standings.stars.has(id)))).map(([id]) => id);
  return {
    AND: [
      holders(manager, taught),
      ...(section || missing || ready || check || noStar ? [{ id: { in: inSection } }] : []),
      ...(role ? [{ id: { in: [...standings.roles.keys()] } }] : []),
      // Someone who isn't a fellow anymore can't move up, and has nobody to check in with.
      ...(ready || check || noStar || role ? [{ ...hasRole("FELLOW"), status: "ACTIVE" as const }] : []),
      ...(q ? [{ OR: [{ name: { contains: q, mode: "insensitive" as const } }, { githubLogin: { contains: q, mode: "insensitive" as const } }] }] : []),
    ],
  };
}
const BY_NAME = [{ name: "asc" as const }, { id: "asc" as const }];
const PLACES = { orderBy: [{ cohort: { startsOn: "asc" } }, { cohort: { createdAt: "asc" } }], select: { role: true, cohortId: true, droppedAt: true, tracks: PLACE_TRACKS.tracks, cohort: { select: { name: true, endsOn: true, semesters: PLACE_TRACKS.cohort.select.semesters } } } } satisfies Prisma.User$cohortMembershipsArgs;
const HOLDER = { id: true, name: true, githubLogin: true, role: true, extraRoles: true, profile: { select: { publicId: true } }, badges: { select: BADGE_SELECT }, cohortMemberships: PLACES } satisfies Prisma.UserSelect;

/** As in managesFellow(). Someone who left is for the staff of their track, and not for whoever taught them, also when that's staff of another track. */
function looksAfter(manager: Manager, places: readonly (Parameters<typeof managesFellow>[1][number] & { droppedAt: Date | null })[], now: Date): boolean {
  if (managesFellow({ ...manager, teaches: [] }, places, now)) return true;
  return managesFellow(manager, places, now) && places.some(({ droppedAt }) => droppedAt === null);
}

function toHolder({ badges, cohortMemberships, role, extraRoles, profile, ...person }: Prisma.UserGetPayload<{ select: typeof HOLDER }>, manager: Manager, standings: Now, now: Date) {
  // The cohort is read a moment after the place, so one that was just deleted is missing.
  const there = cohortMemberships.filter(({ cohort }) => cohort);
  const places = there.filter(({ role: as, cohort }) => as === "FELLOW" && isGoingOn(cohort, now));
  const standing = standings.of.get(person.id);
  return {
    ...person,
    publicId: profile?.publicId ?? null,
    roles: rolesOf({ role, extraRoles }),
    badges: badgesFrom(badges),
    cohorts: there.map(({ cohort }) => cohort.name),
    tracks: tracksOf(trackGroups(places, now)),
    /** Whoever looks may change their badges, and read their entries. */
    mine: looksAfter(manager, places, now),
    /** Null for someone without a section this semester, or whose entries aren't theirs to read. */
    entries: standing ? { ...countEntries(standing.weeks, now), section: standing.section.name, last: standing.last } : null,
    /** What's accepted for the next level, when the list was asked for that. */
    toward: standing?.toward ?? null,
    /** Only for whoever teaches them. */
    checkIns: standing?.checkIns ?? [],
    /** The role badges to decide about, when the list was asked for those. */
    toGive: standings.roles.get(person.id) ?? [],
  };
}
export type BadgeHolder = ReturnType<typeof toHolder>;

/** One page of them, by name. */
export async function listBadgeHolders(db: Db, { page: asked = 1, ...asking }: Asking & { page?: number }) {
  const { manager, now = new Date() } = asking;
  const page = Math.max(1, asked);
  const standings = await loadNow(db, asking, now, asking.filters?.ready || asking.filters?.check);
  const where = filtered(asking, standings, now);
  const [total, rows] = await Promise.all([db.user.count({ where }), db.user.findMany({ where, orderBy: BY_NAME, skip: (page - 1) * BADGES_PAGE_SIZE, take: BADGES_PAGE_SIZE, select: HOLDER })]);
  return { total, page, sections: standings.sections, sprints: standings.sprints, rows: rows.map((row) => toHolder(row, manager, standings, now)) };
}

type Neighbour = { id: string; name: string } | null;
export type FellowToRead = BadgeHolder & { /** What TAs, instructors and staff wrote about their team since they last moved up. The fellow never sees it. */ teamNotes: NoteAboutTheirTeam[]; /** This semester, as counts. Empty for someone without a section. */ weeks: WeekCount[]; /** What's open from before they joined, for someone who came late. Counts too. Null without a section. */ late: LateJoiner | null; /** How the classes went, without a reason. Empty on a track without the ladder. */ classes: WeekClass[]; /** Whether they gave one kudos each sprint. */ gave: SprintKudos[]; semesters: EntrySemester[]; /** What they said at their team's standups. */ standups: SprintStandups[]; /** The roles they had on their team in the sprints that are over. */ roleResults: RoleResult[]; /** What was sent to them after each sprint. */ notes: PromotionNote[]; /** The note to write now, for the sprint whose demo came last. Null before the first one. */ write: NoteToWrite | null; /** What nobody has given feedback on yet, this semester. */ unread: Unread[]; /** The ones before and after them in the same list. */ previous: Neighbour; next: Neighbour };

/** One fellow with their entries. Null for a closed account, and for anyone whose badges the reader can't change. */
export async function loadBadgeHolder(db: Db, userId: string, asking: Asking): Promise<FellowToRead | null> {
  const { manager, taught = false, reader, now = new Date() } = asking;
  const row = await db.user.findFirst({ where: { AND: [holders(manager, taught), { id: userId, status: { not: "CLOSED" } }] }, select: HOLDER });
  if (!row) return null;
  const standings = await loadNow(db, asking, now, asking.filters?.ready || asking.filters?.check);
  const person = toHolder(row, manager, standings, now);
  if (!person.mine) return null;
  const standing = standings.of.get(userId);
  const place = standing?.place;
  const over = standing?.over ?? [];
  const levelAt = row.badges.find(({ kind }) => kind === "LEVEL")?.levelAt ?? null;
  const [semesters, homework, list, classes, notes, roleResults, teamNotes, givenAtOnce, noes] = await Promise.all([
    loadEntrySemesters(db, manager, person, now),
    place ? loadWeeks(db, place, userId, now) : [],
    db.user.findMany({ where: { AND: [{ OR: [filtered(asking, standings, now), { id: userId }] }, { status: { not: "CLOSED" } }] }, orderBy: BY_NAME, select: HOLDER }),
    place && TEAM_BADGES[place.track] ? loadOwnClasses(db, userId, place) : [],
    place ? loadNotes(db, userId, [place.semesterId], (note) => managesTeams(manager, note)) : [],
    // Also for someone on a team without a section, as in the list.
    loadRoleResults(db, { userId, team: place ? { semesterId: place.semesterId } : { semester: semesterNow(now) } }, now),
    reader ? loadNotesSince(db, reader, { userId, semesterId: place?.semesterId, since: levelAt }, now) : [],
    place ? countGivenAtOnce(db, userId, place) : 0,
    place ? slugsWithANo(db, userId, place) : new Set<string>(),
  ]);
  // Also last semester's, like the entries above.
  const standups = await loadStandups(db, userId, [...new Set([...(place ? [place.semesterId] : []), ...semesters.map(({ semesterId }) => semesterId)])], (team) => managesTeams(manager, team), now);
  // They stay in their place here once they're off the list, like after they moved up, so "Next" goes on.
  const others = list.filter((one) => one.id === userId || toHolder(one, manager, standings, now).mine);
  const at = others.findIndex(({ id }) => id === userId);
  const neighbour = (index: number): Neighbour => {
    const one = others[index];
    return one ? { id: one.id, name: one.name.trim() || one.githubLogin || NO_NAME } : null;
  };
  const here = semesters.filter(({ semesterId }) => semesterId === place?.semesterId);
  const weeks = toWeekCounts(homework, now);
  const work = oldWork(homework, noes);
  const late = place ? { work, weeks: weeksToPick(work, weeks.filter(({ current }) => current).at(-1)?.week ?? weeks.at(-1)?.week ?? null), given: givenAtOnce } : null;
  // What counts for a level is from the track they're on now, as in the list.
  const entries = here.filter(({ track }) => place && track === TRACK_LABELS[place.track]).flatMap((semester) => semester.entries);
  const toward = place && TEAM_BADGES[place.track] ? towardNext({ level: person.badges.level, levelAt, entries, weeks, over }) : null;
  // The note can go out once the sprint is over. Teams demo it in that class.
  const last = place ? sprintsOver(place.track, classes, now).at(-1) : undefined;
  const sprints = place && TEAM_BADGES[place.track]?.sprints;
  const write = place && sprints && toward && last ? { semesterId: place.semesterId, sprint: sprintOf(sprints, last.weeks[0]!), weeks: last.weeks, draft: draftNote({ toward, levelAt, last, entries }), northStar: northStarNow(notes.filter(({ sprint }) => sprint !== sprintOf(sprints, last.weeks[0]!))), level: levelLabel(toward.level), levelAt: levelAt?.toISOString() ?? null } : null;
  const teaches = manager.teaches.some((taught) => taught.semesterId === place?.semesterId && taught.track === place?.track);
  const checks = teaches ? checkIns({ toward, over, entries: entries.map(({ week, claims }) => ({ week, noOne: claims.kudos.noOne })) }) : [];
  return { ...person, toward, teamNotes, checkIns: checks, roleResults: roleResults.filter((one) => managesTeams(manager, one)), notes, write, unread: unreadParts(entries), standups, weeks, late, classes: toWeekClasses(classes, now), gave: place ? kudosBySprint(place.track, weeks, here.flatMap((semester) => semester.entries), now) : [], semesters, previous: neighbour(at - 1), next: neighbour(at + 1) };
}
