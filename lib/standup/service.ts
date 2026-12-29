// Who writes and who reads the standup notes. The people on a team write and read their team's. A fellow reads what's about them for good, and so
// does whoever decides about their level. The TAs, instructors and staff of a track read them next to who's doing what. Once a sprint is closed, nobody
// changes its notes. Server only.

import { EARLY } from "../attendance/marks";
import type { Db, Tx } from "../auth/store";
import { notDroppedFrom } from "../cohorts/dropped";
import type { TrackName } from "../permissions";
import { NO_NAME } from "../profiles/name";
import { SEMESTER_NAME, semesterName } from "../semesters";
import { plansOnTeam } from "../team-badges/access";
import { sprintOf, sprintWeeks } from "../team-badges/board";
import { classesOf } from "../team-badges/classes";
import { TEAM_BADGES } from "../team-badges/sets";
import { SPRINT_CLOSED } from "../team-plan/sprint";
import { isEmptyStandup, type Standup, type StandupChange } from "./notes";

const NOTE = { userId: true, week: true, own: true, did: true, next: true, inTheWay: true, writtenAt: true, writtenBy: { select: { name: true } } } as const;
type Row = { userId: string; week: number; own: boolean; did: string; next: string; inTheWay: string; writtenAt: Date; writtenBy: { name: string } | null };

function toStandup(rows: readonly Row[]): Standup {
  const version = (own: boolean) => {
    const row = rows.find((one) => one.own === own);
    return row ? { did: row.did, next: row.next, inTheWay: row.inTheWay, at: row.writtenAt.toISOString(), by: own ? null : row.writtenBy ? row.writtenBy.name.trim() || NO_NAME : null } : null;
  };
  return { note: version(false), own: version(true) };
}

/** The people on a team now, without anyone who was dropped or whose account is closed. */
const here = (cohortId: string) => ({ leftAt: null, user: { AND: [{ status: "ACTIVE" as const }, notDroppedFrom(cohortId)] } });

/** The weeks whose class has started, or starts within the hour. The newest first. */
export const openWeeks = (classes: readonly { week: number; startsAt: Date }[], now: Date) => classes.filter(({ startsAt }) => startsAt.getTime() - EARLY <= now.getTime()).map(({ week }) => week).reverse();

/** The sprint whose closing locks a week's notes. A class after the last sprint's weeks has none. */
const lockedBy = (sprints: Parameters<typeof sprintOf>[0], week: number) => (week > sprints.last ? 0 : sprintOf(sprints, week));

export type StandupPerson = Standup & { member: string; name: string; you: boolean };
export type TeamStandup = { id: string; name: string; cohort: string; /** The ones that can be filled in, the newest first. */ weeks: number[]; week: number | null; /** Its sprint is closed, so nothing changes. */ locked: boolean; /** Who writes them this sprint. Null when nobody was picked. */ tpm: { name: string; you: boolean } | null; people: StandupPerson[] };

/** The standup of every team someone is on now. */
export async function loadTeamStandups(db: Db, userId: string, asked: number | null, now: Date): Promise<TeamStandup[]> {
  const teams = await db.team.findMany({ where: plansOnTeam(userId, now), orderBy: { name: "asc" }, select: { id: true, name: true, track: true, semesterId: true, sectionId: true, cohortId: true, semester: { select: SEMESTER_NAME }, roles: { select: { sprint: true, role: true, userId: true } }, sprints: { where: { closedAt: { not: null } }, select: { sprint: true } } } });
  return Promise.all(
    teams.map(async ({ id, name, track, semesterId, sectionId, cohortId, semester, roles, sprints: closed }) => {
      const { sprints, standupBy } = TEAM_BADGES[track]!;
      const weeks = openWeeks(await classesOf(db, { semesterId, track }, sectionId), now);
      const week = weeks.find((one) => one === asked) ?? weeks[0] ?? null;
      const [members, notes] = await Promise.all([
        db.teamMember.findMany({ where: { teamId: id, ...here(cohortId) }, orderBy: { user: { name: "asc" } }, select: { id: true, userId: true, user: { select: { name: true } } } }),
        week === null ? [] : db.standupNote.findMany({ where: { teamId: id, week }, select: NOTE }),
      ]);
      const people = members.map((one) => ({ member: one.id, name: one.user.name.trim() || NO_NAME, you: one.userId === userId, userId: one.userId, ...toStandup(notes.filter((note) => note.userId === one.userId)) }));
      const picked = week === null ? undefined : roles.find(({ sprint, role }) => sprint === sprintOf(sprints, week) && role === standupBy)?.userId;
      const tpm = people.find((one) => one.userId === picked);
      return { id, name, cohort: semesterName(semester), weeks, week, locked: week !== null && closed.some(({ sprint }) => sprint === lockedBy(sprints, week)), tpm: tpm ? { name: tpm.name, you: tpm.you } : null, people: people.map(({ userId: _account, ...person }) => person) };
    }),
  );
}

export type StandupResult = { ok: true } | { ok: false; status: 404 | 409; message: string };
const no = (status: 404 | 409, message: string) => ({ ok: false, status, message }) as const;

/** Saves someone's note, or takes it away when every box is empty. About yourself it's your own version, and the one the team wrote stays. */
export async function saveStandup(db: Db, { actorId, teamId, week, member, seen, standIn, ...text }: StandupChange & { actorId: string }, now = new Date()): Promise<StandupResult> {
  const team = await db.team.findFirst({ where: { AND: [{ id: teamId }, plansOnTeam(actorId, now)] }, select: { track: true, semesterId: true, sectionId: true, cohortId: true } });
  if (!team) return no(404, "You aren't on that team now.");
  if (!openWeeks(await classesOf(db, team, team.sectionId), now).includes(week)) return no(409, "That class hasn't started yet.");

  return db.$transaction(async (tx: Tx): Promise<StandupResult> => {
    // Two people can fill in the same note. The second one waits here, and then sees that it's there.
    await tx.$queryRaw`SELECT "id" FROM "teams" WHERE "id" = ${teamId} FOR UPDATE`;
    const members = await tx.teamMember.findMany({ where: { teamId, ...here(team.cohortId) }, select: { id: true, userId: true } });
    // They could have left while this waited.
    if (!members.some(({ userId }) => userId === actorId)) return no(404, "You aren't on that team now.");
    const { sprints, standupBy } = TEAM_BADGES[team.track]!;
    // Closing takes the same lock, so nothing is written after it.
    if ((await tx.teamSprint.findUnique({ where: { teamId_sprint: { teamId, sprint: lockedBy(sprints, week) } }, select: { closedAt: true } }))?.closedAt) return no(409, SPRINT_CLOSED);
    const about = members.find(({ id }) => id === member)?.userId;
    if (!about) return no(409, "They aren't on the team anymore. The page shows who is now.");
    const own = about === actorId;
    if (!own && !standIn) {
      const tpm = await tx.teamRole.findUnique({ where: { teamId_sprint_role: { teamId, sprint: sprintOf(sprints, week), role: standupBy } }, select: { userId: true } });
      if (tpm && tpm.userId !== actorId && members.some(({ userId }) => userId === tpm.userId)) return no(409, "Your TPM writes these. If they aren't in class, say so on the page first.");
    }
    const where = { teamId_userId_week_own: { teamId, userId: about, week, own } };
    const before = await tx.standupNote.findUnique({ where, select: { writtenAt: true } });
    if ((before?.writtenAt.toISOString() ?? null) !== seen) return no(409, "Someone else changed this note since you opened the page. It shows the latest now.");
    if (isEmptyStandup(text)) {
      if (before) await tx.standupNote.delete({ where });
      return { ok: true };
    }
    const data = { ...text, writtenById: actorId, writtenAt: now };
    await tx.standupNote.upsert({ where, update: data, create: { teamId, userId: about, week, own, ...data } });
    return { ok: true };
  });
}

/** The notes of one week for these teams, by team and account. Whoever calls it has checked that the reader may see who's doing what there. */
export async function standupsOf(db: Db, teamIds: string[], week: number): Promise<(teamId: string, userId: string) => Standup> {
  const rows = await db.standupNote.findMany({ where: { teamId: { in: teamIds }, week }, select: { teamId: true, ...NOTE } });
  return (teamId, userId) => toStandup(rows.filter((row) => row.teamId === teamId && row.userId === userId));
}

export type WeekStandup = Standup & { week: number; team: string };
/** `sprint` is 0 for the weeks before the first one. */
export type SprintStandups = { semesterId: string; sprint: number; weeks: number[]; notes: WeekStandup[] };

/** The notes about a fellow, by sprint, the newest first. `reads` leaves out the tracks that aren't the reader's. */
export async function loadStandups(db: Db, userId: string, semesterIds: string[], reads: (place: { semesterId: string; track: TrackName }) => boolean = () => true): Promise<SprintStandups[]> {
  const rows = await db.standupNote.findMany({ where: { userId, team: { semesterId: { in: semesterIds } } }, orderBy: [{ week: "desc" }, { teamId: "asc" }], select: { teamId: true, ...NOTE, team: { select: { name: true, semesterId: true, track: true } } } });
  const found: SprintStandups[] = [];
  for (const { teamId, week, team } of rows) {
    const sprints = TEAM_BADGES[team.track]?.sprints;
    if (!sprints || !reads(team)) continue;
    const sprint = sprintOf(sprints, week);
    let group = found.find((one) => one.semesterId === team.semesterId && one.sprint === sprint);
    if (!group) found.push((group = { semesterId: team.semesterId, sprint, weeks: sprint === 0 ? [] : sprintWeeks(sprints, sprint), notes: [] }));
    if (!group.notes.some((one) => one.week === week && one.team === team.name)) group.notes.push({ week, team: team.name, ...toStandup(rows.filter((row) => row.teamId === teamId && row.week === week)) });
  }
  return found.sort((a, b) => semesterIds.indexOf(a.semesterId) - semesterIds.indexOf(b.semesterId));
}
