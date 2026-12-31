// A fellow's own advancement pages: what whoever decides about their level sees, minus what isn't theirs to read. Each page loads only what's on it.

import type { Db } from "../auth/store";
import type { OwnClass } from "../attendance/marks";
import { loadOwnClasses } from "../attendance/service";
import { fellowPlace, type HomeworkPlace, type HomeworkViewer } from "../homework/access";
import { loadWeeks } from "../homework/fellow";
import type { Dimension } from "../homework/entry";
import { loadStandups, type SprintStandups } from "../standup/service";
import { onTeam } from "../team-badges/access";
import { loadRoleResults, type RoleResult } from "../team-badges/role-badges";
import { loadOwnEntries, loadOwnKudos, semestersOf, type EntrySemester, type Thanks } from "./advocacy";
import { badgesFrom, LEVELS, type Level } from "./badges";
import { acceptedByPart, kudosBySprint, newestWritten, type SprintKudos } from "./evidence";
import { usesLadder } from "./ladder";
import type { PromotionNote } from "./promotion-note";
import { loadNotes } from "./promotion-notes";
import { waitingFor, type Waiting } from "./waiting";
import { toWeekCounts, type WeekCount } from "./weeks";

type Asked = { viewer: HomeworkViewer; userId: string; now: Date };

/** What the bar of each of the pages says. */
export type AdvancementTop = { /** Null for someone who isn't in a section now. */ section: string | null; /** Null before the semester. */ week: number | null; /** The entry to write now, if there is one. */ entry: string | null };
/** Without what whoever decides said about it. */
export type OwnRoleResult = Omit<RoleResult, "declined">;
export type OwnEntries = Omit<EntrySemester, "thanks">;
/** `name` is only there when they have notes from more than one semester, because each starts with a Sprint 1. */
export type OwnStandups = SprintStandups & { name?: string };

export type OwnLevel = { top: AdvancementTop; level: Level; /** Whether their track has the ladder. */ ladder: boolean; /** How many claims were accepted for each part in the newest semester, at any level. */ accepted: Record<Dimension, number>; /** What their instructor wrote after each sprint. */ notes: PromotionNote[] };
export type OwnEvidence = { top: AdvancementTop; semesters: OwnEntries[] };
export type OwnWeeks = { top: AdvancementTop; weeks: WeekCount[]; /** Their section's classes, also the ones to come. */ classes: OwnClass[] };
export type OwnKudos = { top: AdvancementTop; /** The roles on their team, in the sprints that are over and the one that's on. */ roles: OwnRoleResult[]; /** The track with the ladder is the one with roles on its teams, unless every team they're on now has its own ways. */ picksRoles: boolean; kudos: Thanks[]; /** Whether they gave one kudos each sprint. */ gave: SprintKudos[] };
export type OwnNotes = { top: AdvancementTop; sprints: OwnStandups[] };

/** Their weeks, and what the bar says from them. */
async function loadTop(db: Db, { viewer, userId, now }: Asked) {
  const place = fellowPlace(viewer);
  const homework = place ? await loadWeeks(db, place, userId, now) : [];
  const open = homework.filter(({ due }) => due === null || due > now).flatMap(({ week, items }) => items.filter(({ kind, progress }) => kind === "ENTRY" && (progress === "started" || progress === "not-started")).map(({ slug }) => `/homework/week/${week}/${slug}`));
  const weeks = toWeekCounts(homework, now);
  const top: AdvancementTop = { section: place?.sectionName ?? null, week: weeks.find(({ current }) => current)?.week ?? null, entry: open[0] ?? null };
  return { place, weeks, top };
}

const semestersIn = (semesters: readonly { semesterId: string }[]) => [...new Set(semesters.map(({ semesterId }) => semesterId))];

export async function loadOwnLevel(db: Db, asked: Asked): Promise<OwnLevel> {
  const { userId, now } = asked;
  const [{ place, top }, badges, semesters] = await Promise.all([loadTop(db, asked), db.badge.findMany({ where: { userId }, select: { kind: true, level: true } }), loadOwnEntries(db, userId, now)]);
  return { top, level: badgesFrom(badges).level, ladder: usesLadder(place?.track), accepted: acceptedByPart(newestWritten(semesters)?.entries ?? []), notes: await loadNotes(db, userId, semestersIn(semesters)) };
}

export async function loadOwnEvidence(db: Db, asked: Asked): Promise<OwnEvidence> {
  const [{ top }, semesters] = await Promise.all([loadTop(db, asked), loadOwnEntries(db, asked.userId, asked.now)]);
  return { top, semesters };
}

export async function loadOwnWeeks(db: Db, asked: Asked): Promise<OwnWeeks> {
  const place = fellowPlace(asked.viewer);
  const [{ top, weeks }, classes] = await Promise.all([loadTop(db, asked), place ? loadOwnClasses(db, asked.userId, place) : []]);
  return { top, weeks, classes };
}

/** Whether they gave one kudos each sprint of this semester. */
const gaveIn = (place: HomeworkPlace | null, weeks: WeekCount[], semesters: OwnEntries[], now: Date) => (place ? kudosBySprint(place.track, weeks, semesters.filter(({ semesterId }) => semesterId === place.semesterId).flatMap(({ entries }) => entries), now) : []);

export async function loadOwnBadgesAndKudos(db: Db, asked: Asked): Promise<OwnKudos> {
  const { viewer, userId, now } = asked;
  const [{ place, top, weeks }, semesters, profile, teams] = await Promise.all([
    loadTop(db, asked),
    loadOwnEntries(db, userId, now),
    db.profile.findUnique({ where: { userId }, select: { publicId: true } }),
    db.team.findMany({ where: onTeam(userId, now), select: { plansHere: true, noProject: true } }),
  ]);
  const [roles, kudos] = await Promise.all([
    loadRoleResults(db, { userId, team: { semesterId: { in: semestersIn(semesters) } } }, now, { alsoNow: true }),
    loadOwnKudos(db, { id: userId, publicId: profile?.publicId ?? "", dropped: viewer.droppedOut === true }, now),
  ]);
  return {
    top,
    roles: roles.map(({ declined: _declined, ...result }) => result),
    picksRoles: usesLadder(place?.track) && (teams.length === 0 || teams.some(({ plansHere, noProject }) => plansHere && !noProject)),
    kudos,
    gave: gaveIn(place, weeks, semesters, now),
  };
}

export async function loadOwnStandups(db: Db, asked: Asked): Promise<OwnNotes> {
  const { userId, now } = asked;
  const [{ top }, semesters] = await Promise.all([loadTop(db, asked), semestersOf(db, userId, now)]);
  const sprints = await loadStandups(db, userId, semestersIn(semesters), undefined, now);
  const several = semestersIn(sprints).length > 1;
  return { top, sprints: sprints.map((sprint) => ({ ...sprint, ...(several && { name: semesters.find(({ semesterId }) => semesterId === sprint.semesterId)!.name }) })) };
}

/** The sprint they still owe a kudos for, and the entry where they can give it. Null when there's nothing to ask. */
export async function loadKudosToGive(db: Db, asked: Asked): Promise<{ sprint: SprintKudos; entry: string } | null> {
  const [{ place, weeks, top }, semesters] = await Promise.all([loadTop(db, asked), loadOwnEntries(db, asked.userId, asked.now)]);
  const sprint = gaveIn(place, weeks, semesters, asked.now).find(({ is }) => is === "open");
  return sprint && top.entry ? { sprint, entry: top.entry } : null;
}

/** What stands in the way of a fellow's next level, for the page of their weekly entry. Without a level to move up to, only their classes. */
export async function loadWaiting(db: Db, { place, userId, now }: { place: HomeworkPlace; userId: string; now: Date }): Promise<Waiting> {
  const [badges, weeks, classes] = await Promise.all([db.badge.findMany({ where: { userId }, select: { kind: true, level: true } }), loadWeeks(db, place, userId, now), loadOwnClasses(db, userId, place)]);
  const waiting = waitingFor({ track: place.track, weeks, classes, now });
  return badgesFrom(badges).level >= LEVELS.at(-1)! ? { ...waiting, ladder: false, missing: [], late: [] } : waiting;
}
