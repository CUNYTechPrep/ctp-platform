// Who writes and who reads the notes about teams: the TAs and the instructors of a track, and the staff who look after its fellows, while the
// semester is on. Never someone who is or was on that team, whatever else they do here. Nothing that a fellow, a partner or an AI gets reads
// this. Server only.

import { loadWho } from "../admin/roles";
import { writeAudit } from "../admin/write-audit";
import { loadOutcomes } from "../attendance/service";
import type { Db, Tx } from "../auth/store";
import { notDroppedFrom } from "../cohorts/dropped";
import { DAY_MS } from "../going-on";
import { canReadSection, canReviewSection, type HomeworkViewer } from "../homework/access";
import { can, fellowsOf, TRACKS, type TrackName } from "../permissions";
import { NO_NAME } from "../profiles/name";
import { SEMESTER_NAME, semesterName, semesterNow } from "../semesters";
import { openWeeks } from "../standup/service";
import { classesOf } from "../team-badges/classes";
import { TEAM_BADGES } from "../team-badges/sets";
import { loadTeamWork, type WorkTeam } from "../team-badges/work";
import { isWorry, KEEP_DAYS, type NoteChange, type TeamNote } from "./notes";

type Who = Awaited<ReturnType<typeof loadWho>>;
/** `who` is what their account may do now, and null for one that isn't active. */
export type Reader = { viewer: HomeworkViewer; who: Who };
export const loadReader = async (db: Db, viewer: HomeworkViewer): Promise<Reader> => ({ viewer, who: await loadWho(db, viewer.userId) });
/** Without what they may do as staff, for a page that's only about what they teach. */
export const asTeacher = ({ viewer, who }: Reader): Reader => ({ viewer, who: who && { ...who, staffRoles: [], extraPermissions: [] } });

type Of = { semesterId: string; track: TrackName };
const looksAfterFellows = ({ who }: Reader, track: TrackName) => who !== null && can(who, fellowsOf(track));
const mayRead = (reader: Reader, place: Of) => reader.who !== null && (canReadSection(reader.viewer, place) || looksAfterFellows(reader, place.track));
/** Whether someone takes notes on any team at all. */
export const takesNotes = (reader: Reader) => reader.who !== null && (reader.viewer.places.some(({ role }) => role !== "FELLOW") || TRACKS.some((track) => looksAfterFellows(reader, track)));
/** Nobody reads what was written about a team of their own. */
const notTheirs = ({ viewer }: Reader) => ({ members: { none: { userId: viewer.userId } } });

export type NoteSection = Of & { id: string; name: string; slug: string; cohortId: string; semester: string };

/** The sections whose teams someone takes notes on, their own first. */
export async function noteSections(db: Db, reader: Reader, now: Date): Promise<NoteSection[]> {
  const rows = await db.section.findMany({ where: { semester: semesterNow(now) }, orderBy: [{ semester: { startsOn: "desc" } }, { track: "desc" }, { slug: "asc" }, { id: "asc" }], select: { id: true, name: true, slug: true, cohortId: true, semesterId: true, track: true, semester: { select: SEMESTER_NAME } } });
  const theirs = rows.filter((section) => mayRead(reader, section)).map(({ semester, ...section }) => ({ ...section, semester: semesterName(semester) }));
  const own = (section: NoteSection) => canReviewSection(reader.viewer, section);
  return [...theirs.filter(own), ...theirs.filter((section) => !own(section))];
}

const NOTE = { id: true, teamId: true, week: true, authorId: true, worry: true, text: true, followUp: true, followedUpAt: true, createdAt: true, writtenAt: true, author: { select: { name: true } } } as const;
type Row = { id: string; week: number; authorId: string | null; worry: number; text: string; followUp: string; followedUpAt: Date | null; createdAt: Date; writtenAt: Date; author: { name: string } | null };
const toNote = ({ viewer }: Reader, { authorId, worry, author, followedUpAt, createdAt, writtenAt, id, week, text, followUp }: Row): TeamNote => ({
  id,
  week,
  worry: isWorry(worry) ? worry : 5,
  text,
  followUp,
  followedUp: followedUpAt !== null,
  by: author ? author.name.trim() || NO_NAME : null,
  mine: authorId === viewer.userId,
  at: writtenAt.toISOString(),
  changed: writtenAt.getTime() - createdAt.getTime() > 60_000,
});
const NEWEST = [{ week: "desc" as const }, { writtenAt: "desc" as const }];

/** What the platform knows next to a note. A part that isn't there is left out. */
export type TeamFacts = { plan: WorkTeam["plan"]; roles: { role: string; name: string }[]; /** The week of the standup, when the team has one here. */ standupWeek: number | null; standups: { name: string; did: string; next: string; inTheWay: string }[]; /** Null when the class isn't confirmed, or the reader doesn't see who was there. */ away: { name: string; excused: boolean }[] | null };
export type TeamToNote = { id: string; name: string; project: string; /** Its sprint page is there to open. */ plansHere: boolean; people: string[]; notes: TeamNote[]; /** Of earlier weeks. */ before: TeamNote[]; /** What someone wanted to look at again, and nobody ticked off yet. */ followUps: TeamNote[]; facts: TeamFacts };
export type NotesPage = { sections: NoteSection[]; section: NoteSection | null; /** The ones with a class that started, the newest first. */ weeks: number[]; week: number | null; teams: TeamToNote[] };

/** The teams of a section with what was written about each one in a week. Null for someone who takes no notes anywhere. */
export async function loadNotesPage(db: Db, reader: Reader, asked: { section: string | null; week: number | null }, now: Date): Promise<NotesPage | null> {
  if (!takesNotes(reader)) return null;
  const sections = await noteSections(db, reader, now);
  const section = asked.section === null ? sections[0] : sections.find(({ id }) => id === asked.section);
  if (!section) return asked.section === null ? { sections, section: null, weeks: [], week: null, teams: [] } : null;
  const { semesterId, track, cohortId, id: sectionId } = section;
  const weeks = openWeeks(await classesOf(db, section, sectionId), now);
  const week = weeks.find((one) => one === asked.week) ?? weeks[0] ?? null;
  const teams = await db.team.findMany({
    where: { AND: [{ semesterId, track, OR: [{ sectionId }, { sectionId: null }] }, notTheirs(reader)] },
    orderBy: { name: "asc" },
    select: { id: true, name: true, project: true, plansHere: true, noProject: true, notes: { where: { week: { lte: week ?? 0 } }, orderBy: NEWEST, select: NOTE }, members: { where: { leftAt: null, user: { AND: [{ status: "ACTIVE" }, notDroppedFrom(cohortId)] } }, orderBy: { user: { name: "asc" } }, select: { userId: true, user: { select: { name: true } } } } },
  });
  const seesWhoWasThere = canReviewSection(reader.viewer, section) || looksAfterFellows(reader, track);
  const [work, outcomes] = await Promise.all([
    week !== null && TEAM_BADGES[track] ? loadTeamWork(db, { id: `${semesterId}.${track}`, name: "", semesterId, track }, { viewer: reader.viewer, section: sectionId, week, now }) : null,
    week !== null && seesWhoWasThere ? loadOutcomes(db, teams.flatMap(({ members }) => members.map(({ userId }) => userId)), { semesterId, track, sectionId }) : null,
  ]);
  return {
    sections,
    section,
    weeks,
    week,
    teams: teams.map(({ id, name, project, plansHere, noProject, notes: rows, members }) => {
      const notes = rows.map((row) => toNote(reader, row));
      const known = work?.teams.find((one) => one.id === id);
      const people = members.map(({ userId, user }) => ({ userId, name: user.name.trim() || NO_NAME }));
      const went = outcomes && people.map(({ userId, name: who }) => ({ name: who, outcome: outcomes.get(userId)?.find((one) => one.week === week)?.outcome }));
      return {
        id,
        name,
        project,
        plansHere: plansHere && !noProject && TEAM_BADGES[track] !== undefined,
        people: people.map((one) => one.name),
        notes: notes.filter((note) => note.week === week),
        before: notes.filter((note) => note.week !== week),
        followUps: notes.filter((note) => note.week !== week && note.followUp !== "" && !note.followedUp),
        facts: {
          plan: known?.plan ?? null,
          roles: (known?.people ?? []).flatMap((one) => one.roles.map((role) => ({ role, name: one.name }))),
          standupWeek: known?.standup ?? null,
          // Their own version when they wrote one.
          standups: (known?.people ?? []).flatMap(({ name: who, standup: { own, note } }) => (own ?? note ? [{ name: who, did: (own ?? note)!.did, next: (own ?? note)!.next, inTheWay: (own ?? note)!.inTheWay }] : [])),
          away: went?.some(({ outcome }) => outcome) ? went.flatMap(({ name: who, outcome }) => (outcome === "excused" || outcome === "unexcused" ? [{ name: who, excused: outcome === "excused" }] : [])) : null,
        },
      };
    }),
  };
}

const ONE_TEAM = { id: true, name: true, cohortId: true, semesterId: true, track: true, sectionId: true } as const;
const findTeam = async (db: Db | Tx, reader: Reader, teamId: string, now: Date) => {
  const team = await db.team.findFirst({ where: { AND: [{ id: teamId, semester: semesterNow(now) }, notTheirs(reader)] }, select: ONE_TEAM });
  return team && mayRead(reader, team) ? team : null;
};

export type OneTeamsNotes = { id: string; name: string; sectionId: string | null; notes: TeamNote[] };
/** Everything that was written about one team this semester, the newest first. */
export async function loadTeamNotes(db: Db, reader: Reader, teamId: string, now: Date): Promise<OneTeamsNotes | null> {
  const team = await findTeam(db, reader, teamId, now);
  if (!team) return null;
  const rows = await db.teamNote.findMany({ where: { teamId }, orderBy: NEWEST, select: NOTE });
  return { id: team.id, name: team.name, sectionId: team.sectionId, notes: rows.map((row) => toNote(reader, row)) };
}

export type NoteAboutTheirTeam = TeamNote & { team: string };
/** What was written about a fellow's teams while they were on them, since they last moved up. For whoever decides about their level, next to what they did. */
export async function loadNotesSince(db: Db, reader: Reader, { userId, semesterId, since }: { userId: string; /** Every semester that's on, for someone without a section. */ semesterId?: string; since: Date | null }, now: Date): Promise<NoteAboutTheirTeam[]> {
  if (userId === reader.viewer.userId) return [];
  const teams = await db.team.findMany({ where: { AND: [{ ...(semesterId !== undefined && { semesterId }), semester: semesterNow(now), members: { some: { userId } } }, notTheirs(reader)] }, select: { ...ONE_TEAM, members: { where: { userId }, select: { joinedAt: true, leftAt: true } }, notes: { ...(since && { where: { createdAt: { gt: since } } }), orderBy: NEWEST, select: NOTE } } });
  return teams
    .filter((team) => mayRead(reader, team))
    .flatMap(({ name, members, notes }) => notes.filter(({ createdAt }) => members.some(({ joinedAt, leftAt }) => joinedAt <= createdAt && (leftAt === null || createdAt <= leftAt))).map((row) => ({ ...toNote(reader, row), team: name })))
    .sort((a, b) => b.week - a.week || b.at.localeCompare(a.at));
}

export type NoteResult = { ok: true } | { ok: false; status: 404 | 409; message: string };
const no = (status: 404 | 409, message: string) => ({ ok: false, status, message }) as const;
const NOT_THERE = no(404, "That team isn't there, or it isn't yours to take notes on.");
const NO_NOTE = no(404, "That note isn't there anymore.");
const CHANGED = no(409, "This note was changed since you opened the page, maybe by you in another tab. What you typed is still here.");

const about = ({ cohortId, name, track }: { cohortId: string; name: string; track: TrackName }, week: number) => ({ cohortId, team: name, track, week });

/** Saves someone's own note about a team. A colleague's note about the same week stays as it is. */
export async function saveNote(db: Db, reader: Reader, { teamId, week, seen, ...words }: NoteChange, now = new Date()): Promise<NoteResult> {
  const actorId = reader.viewer.userId;
  const place = await findTeam(db, reader, teamId, now);
  if (!place) return NOT_THERE;
  if (!openWeeks(await classesOf(db, place, place.sectionId), now).includes(week)) return no(409, "That class hasn't started yet.");
  return db.$transaction(async (tx): Promise<NoteResult> => {
    // Removing an account takes its lock before the team's, so this does too. Nothing is written for one that was just removed.
    if ((await tx.$queryRaw<unknown[]>`SELECT "id" FROM "users" WHERE "id" = ${actorId} AND "status" = 'ACTIVE' FOR SHARE`).length === 0) return NOT_THERE;
    // Two tabs can save at once. The second one waits here, and then sees what the first did.
    await tx.$queryRaw`SELECT "id" FROM "teams" WHERE "id" = ${teamId} FOR UPDATE`;
    const team = await findTeam(tx, reader, teamId, now);
    if (!team) return NOT_THERE;
    const before = await tx.teamNote.findFirst({ where: { teamId, week, authorId: actorId }, select: { id: true, writtenAt: true, followUp: true } });
    if ((before?.writtenAt.toISOString() ?? null) !== seen) return CHANGED;
    // A new thing to look at isn't ticked off yet.
    if (before) {
      await tx.teamNote.update({ where: { id: before.id }, data: { ...words, writtenAt: now, ...(before.followUp !== words.followUp && { followedUpAt: null, followedUpById: null }) } });
      await writeAudit(tx, { actorId, action: "team.note_changed", targetType: "team", targetId: teamId, metadata: about(team, week) });
    } else await tx.teamNote.create({ data: { teamId, week, authorId: actorId, ...words, createdAt: now, writtenAt: now } });
    // Nobody needs the ones of a cohort that's long over.
    await tx.teamNote.deleteMany({ where: { team: { cohort: { endsOn: { lt: new Date(now.getTime() - KEEP_DAYS * DAY_MS) } } } } });
    return { ok: true };
  });
}

/** Only its author deletes a note. */
export async function deleteNote(db: Db, reader: Reader, { id, seen }: { id: string; seen: string }, now = new Date()): Promise<NoteResult> {
  return db.$transaction(async (tx): Promise<NoteResult> => {
    const note = await tx.teamNote.findFirst({ where: { id, authorId: reader.viewer.userId }, select: { teamId: true, week: true } });
    if (!note) return NO_NOTE;
    // The account first and then the team, like when a note is saved.
    await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${reader.viewer.userId} FOR SHARE`;
    // Another tab can be saving it. Then this one waits, and sees that it changed.
    await tx.$queryRaw`SELECT "id" FROM "teams" WHERE "id" = ${note.teamId} FOR UPDATE`;
    const team = await findTeam(tx, reader, note.teamId, now);
    if (!team) return NO_NOTE;
    const { count } = await tx.teamNote.deleteMany({ where: { id, writtenAt: new Date(seen) } });
    if (count === 0) return CHANGED;
    await writeAudit(tx, { actorId: reader.viewer.userId, action: "team.note_deleted", targetType: "team", targetId: note.teamId, metadata: about(team, note.week) });
    return { ok: true };
  });
}

/** Ticks off what a note said to look at again, or puts it back. Anyone who takes notes on that team can. */
export async function tickFollowUp(db: Db, reader: Reader, { id, done, seen }: { id: string; done: boolean; seen: string }, now = new Date()): Promise<NoteResult> {
  const note = await db.teamNote.findUnique({ where: { id }, select: { teamId: true } });
  if (!note || !(await findTeam(db, reader, note.teamId, now))) return NO_NOTE;
  const { count } = await db.teamNote.updateMany({ where: { id, followUp: { not: "" }, writtenAt: new Date(seen) }, data: { followedUpAt: done ? now : null, followedUpById: done ? reader.viewer.userId : null } });
  return count > 0 ? { ok: true } : no(409, "This note was changed since you opened the page. It shows the latest now.");
}
