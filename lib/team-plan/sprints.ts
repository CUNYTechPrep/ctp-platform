// Planning, looking back on and closing a team's sprints. The people on a team write, the TPM first. The TAs, instructors and staff of its track
// read it, and the staff can open a closed one again. Server only.

import { OTHER_TEAM } from "../admin/scope";
import { writeAudit } from "../admin/write-audit";
import { EARLY } from "../attendance/marks";
import type { Db, Tx } from "../auth/store";
import { notDroppedFrom } from "../cohorts/dropped";
import { can, fellowsOf, type Who } from "../permissions";
import { NO_NAME } from "../profiles/name";
import { SEMESTER_NAME, semesterName } from "../semesters";
import { openWeeks } from "../standup/service";
import { onProjectTeam, type Place } from "../team-badges/access";
import { classesOf } from "../team-badges/classes";
import { countsFrom, loadRepoWork } from "../team-badges/milestones";
import { sprintsNow } from "../team-badges/roles";
import { TEAM_BADGES } from "../team-badges/sets";
import { beforeClosing, SPRINT_CLOSED, sprintWork, type SprintTextChange, type SprintWork, type Written } from "./sprint";

type When = Awaited<ReturnType<typeof sprintsNow>>[number];
export type SprintClosed = { at: Date; by: string | null; /** Null without the GitHub app. */ features: { all: number; done: number; left: number[] } | null };
export type TeamSprintPage = {
  id: string;
  name: string;
  cohort: string;
  /** The ones to look at, the newest first: up to the next one, which can be planned already. */
  sprints: { sprint: number; closed: boolean }[];
  sprint: number;
  weeks: number[];
  is: When["is"];
  tpm: { name: string; you: boolean } | null;
  roles: { id: string; name: string; holder: string | null }[];
  plan: Written | null;
  retro: Written | null;
  /** What the team said it would try, in the retro of the sprint before. */
  tryNow: string | null;
  /** Null without the app on its repo. */
  work: SprintWork | null;
  closed: SprintClosed | null;
  /** What can still be written now, by someone on the team. */
  open: { plan: boolean; retro: boolean };
  before: string[];
};

const BY = { select: { name: true } } as const;
const ROW = { sprint: true, goal: true, away: true, waitsOn: true, plannedAt: true, plannedBy: BY, wentWell: true, change: true, tryNext: true, retroAt: true, retroBy: BY, closedAt: true, closedBy: BY, featuresAll: true, featuresDone: true, featuresLeft: true } as const;
const TEAM = { id: true, name: true, track: true, semesterId: true, sectionId: true, cohortId: true, repoUrl: true, repoLabels: true, semester: { select: { startsOn: true, ...SEMESTER_NAME } } } as const;
const teamsFor = (db: Db, where: object) => db.team.findMany({ where, orderBy: { name: "asc" }, select: { ...TEAM, sprints: { select: ROW }, roles: { select: { sprint: true, role: true, userId: true, user: { select: { name: true } } } } } });
type Team = Awaited<ReturnType<typeof teamsFor>>[number];

const nameOf = (by: { name: string } | null) => (by ? by.name.trim() || NO_NAME : null);
const here = (cohortId: string) => ({ leftAt: null, user: { AND: [{ status: "ACTIVE" as const }, notDroppedFrom(cohortId)] } });

/** The plan is open for the sprint that's on and the next one. The retro and closing open an hour before the sprint's last class, and stay open until someone closes it. */
function openNow(all: readonly When[], one: When, closed: boolean, now: Date) {
  const next = all.find(({ is }) => is === "ahead");
  return { plan: !closed && (one.is === "now" || one === next), retro: !closed && one.lastClass !== null && one.lastClass.getTime() - EARLY <= now.getTime() };
}

const DAY = 24 * 60 * 60 * 1000;
/** The one that's on. For the rest of the day after a sprint's last class it's still that one, until it's closed. */
function sprintToOpen(shown: readonly When[], isClosed: (sprint: number) => boolean, now: Date): When {
  const justOver = shown.find(({ sprint, lastClass }) => lastClass !== null && lastClass <= now && now.getTime() - lastClass.getTime() < DAY && !isClosed(sprint));
  return justOver ?? shown.find(({ is }) => is === "now") ?? shown[0]!;
}

async function toPage(db: Db, team: Team, asked: number | null, userId: string | null, now: Date): Promise<TeamSprintPage> {
  const [all, classes, members] = await Promise.all([sprintsNow(db, team, now), classesOf(db, team, team.sectionId), db.teamMember.findMany({ where: { teamId: team.id, ...here(team.cohortId) }, select: { userId: true } })]);
  const next = all.find(({ is }) => is === "ahead");
  const shown = all.filter((one) => one.is !== "ahead" || one === next).reverse();
  const rowOf = (sprint: number) => team.sprints.find((one) => one.sprint === sprint);
  const isClosed = (sprint: number) => Boolean(rowOf(sprint)?.closedAt);
  const one = shown.find(({ sprint }) => sprint === asked) ?? sprintToOpen(shown, isClosed, now);
  const row = rowOf(one.sprint);
  const repo = (await loadRepoWork(db, [team], countsFrom(team.semester, classes))).get(team.id);
  const work = repo ? sprintWork(repo, one.weeks) : null;
  const open = openNow(all, one, isClosed(one.sprint), now);
  const stoodUp = open.retro ? openWeeks(classes, now).filter((week) => one.weeks.includes(week)).reverse() : [];
  const notes = stoodUp.length > 0 ? await db.standupNote.findMany({ where: { teamId: team.id, week: { in: stoodUp } }, select: { userId: true, week: true } }) : [];
  const { roles, standupBy } = TEAM_BADGES[team.track]!;
  // Someone who left the team doesn't have the role anymore.
  const holder = (sprint: number, role: string) => team.roles.find((pick) => pick.sprint === sprint && pick.role === role && members.some((member) => member.userId === pick.userId));
  const tpm = holder(one.sprint, standupBy);
  const after = all.find(({ sprint }) => sprint === one.sprint + 1);
  return {
    id: team.id,
    name: team.name,
    cohort: semesterName(team.semester),
    sprints: shown.map(({ sprint }) => ({ sprint, closed: isClosed(sprint) })),
    sprint: one.sprint,
    weeks: one.weeks,
    is: one.is,
    tpm: tpm ? { name: nameOf(tpm.user)!, you: tpm.userId === userId } : null,
    roles: roles.map(({ id, name }) => ({ id, name, holder: nameOf(holder(one.sprint, id)?.user ?? null) })),
    plan: row?.plannedAt ? { text: { goal: row.goal, away: row.away, waitsOn: row.waitsOn }, at: row.plannedAt.toISOString(), by: nameOf(row.plannedBy) } : null,
    retro: row?.retroAt ? { text: { wentWell: row.wentWell, change: row.change, tryNext: row.tryNext }, at: row.retroAt.toISOString(), by: nameOf(row.retroBy) } : null,
    tryNow: rowOf(one.sprint - 1)?.tryNext || null,
    // What's carried over is for a plan that can still change.
    work: work && one.is === "over" ? { ...work, carried: [], noWeek: [] } : work,
    closed: row?.closedAt ? { at: row.closedAt, by: nameOf(row.closedBy), features: row.featuresAll === null ? null : { all: row.featuresAll, done: row.featuresDone ?? 0, left: row.featuresLeft } } : null,
    open,
    before: beforeClosing({ left: work?.features.filter(({ done }) => !done).length ?? 0, retro: Boolean(row?.retroAt), unwritten: stoodUp.filter((week) => members.some(({ userId }) => !notes.some((note) => note.week === week && note.userId === userId))), next: after ? { sprint: after.sprint, goal: Boolean(rowOf(after.sprint)?.goal), tpm: holder(after.sprint, standupBy) !== undefined } : null }),
  };
}

/** A sprint of every team with a project that someone is on now. */
export async function loadOwnSprints(db: Db, userId: string, asked: number | null, now: Date): Promise<TeamSprintPage[]> {
  return Promise.all((await teamsFor(db, onProjectTeam(userId, now))).map((team) => toPage(db, team, asked, userId, now)));
}

export type SprintToRead = TeamSprintPage & { /** They're staff of its track, so they can open a closed one again. */ reopens: boolean };
/** One team's, for someone who may see who's doing what in these places (workPlaces). Null for any other team, and for one without a project. */
export async function loadSprintToRead(db: Db, places: readonly Place[], who: Who, teamId: string, asked: number | null, now: Date): Promise<SprintToRead | null> {
  if (places.length === 0) return null;
  const [team] = await teamsFor(db, { id: teamId, noProject: false, OR: places.map(({ semesterId, track }) => ({ semesterId, track })) });
  return team ? { ...(await toPage(db, team, asked, null, now)), reopens: can(who, fellowsOf(team.track)) } : null;
}

export type SprintResult = { ok: true } | { ok: false; status: 403 | 404 | 409; message: string };
const no = (status: 403 | 404 | 409, message: string) => ({ ok: false, status, message }) as const;
const CLOSED = no(409, SPRINT_CLOSED);

type Asked = { actorId: string; teamId: string; sprint: number; standIn: boolean };
/** Checks that someone may write for this sprint now, and does it while nobody else can. */
async function asTeam(db: Db, { actorId, teamId, sprint, standIn }: Asked, now: Date, write: (tx: Tx, about: { team: Pick<Team, "id" | "name" | "track" | "cohortId" | "semester">; open: ReturnType<typeof openNow>; work: SprintWork | null }) => Promise<SprintResult>, withWork = false): Promise<SprintResult> {
  const team = await db.team.findFirst({ where: { AND: [{ id: teamId }, onProjectTeam(actorId, now)] }, select: TEAM });
  if (!team) return no(404, "You aren't on that team now.");
  const all = await sprintsNow(db, team, now);
  const one = all.find((each) => each.sprint === sprint);
  if (!one) return no(404, "There's no such sprint.");
  const repo = withWork ? (await loadRepoWork(db, [team], countsFrom(team.semester, await classesOf(db, team, team.sectionId)))).get(team.id) : undefined;
  return db.$transaction(async (tx: Tx): Promise<SprintResult> => {
    // Removing their account takes their name off. So that comes first and they aren't on the team anymore, or it comes after this.
    await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${actorId} FOR SHARE`;
    // Two people can write at once. The second one waits here, and then sees what the first did.
    await tx.$queryRaw`SELECT "id" FROM "teams" WHERE "id" = ${teamId} FOR UPDATE`;
    // Staff could have taken its project off while this waited.
    if ((await tx.team.count({ where: { id: teamId, noProject: false } })) === 0) return no(404, "Your team has no project now, so it has no sprints.");
    const members = await tx.teamMember.findMany({ where: { teamId, ...here(team.cohortId) }, select: { userId: true } });
    // They could have left while this waited.
    if (!members.some(({ userId }) => userId === actorId)) return no(404, "You aren't on that team now.");
    const tpm = standIn ? null : await tx.teamRole.findUnique({ where: { teamId_sprint_role: { teamId, sprint, role: TEAM_BADGES[team.track]!.standupBy } }, select: { userId: true } });
    if (tpm && tpm.userId !== actorId && members.some(({ userId }) => userId === tpm.userId)) return no(409, "Your TPM does this. If they aren't here, say so on the page first.");
    const row = await tx.teamSprint.findUnique({ where: { teamId_sprint: { teamId, sprint } }, select: { closedAt: true } });
    if (row?.closedAt) return CLOSED;
    return write(tx, { team, open: openNow(all, one, false, now), work: repo ? sprintWork(repo, one.weeks) : null });
  });
}

/** Saves the plan or the retro. With every box empty, it's as if nobody wrote it. */
export function saveSprintText(db: Db, change: SprintTextChange & { actorId: string }, now = new Date()): Promise<SprintResult> {
  const { teamId, sprint, actorId, seen } = change;
  return asTeam(db, change, now, async (tx, { open }) => {
    if (!open[change.part]) return no(409, change.part === "plan" ? "You can plan the sprint that's on and the next one." : "The retro opens an hour before the sprint's last class.");
    const where = { teamId_sprint: { teamId, sprint } };
    const before = await tx.teamSprint.findUnique({ where, select: { plannedAt: true, retroAt: true } });
    const saved = change.part === "plan" ? before?.plannedAt : before?.retroAt;
    if ((saved?.toISOString() ?? null) !== seen) return no(409, "Someone else changed this since you opened the page. It shows the latest now.");
    const [by, at] = Object.values(change.text).every((text) => text === "") ? [null, null] : [actorId, now];
    const data = change.part === "plan" ? { ...change.text, plannedById: by, plannedAt: at } : { ...change.text, retroById: by, retroAt: at };
    await tx.teamSprint.upsert({ where, update: data, create: { teamId, sprint, ...data } });
    return { ok: true };
  });
}

const audited = ({ id, name, cohortId, track, semester }: Pick<Team, "id" | "name" | "track" | "cohortId" | "semester">, sprint: number) => ({ teamId: id, team: name, cohortId, term: semester.term, track, sprint });

/** Closes a sprint, and keeps how much of it was done. What's written about it can't change after that, and neither can its standup notes (saveStandup). */
export function closeSprint(db: Db, asked: Asked, now = new Date()): Promise<SprintResult> {
  const { teamId, sprint, actorId } = asked;
  return asTeam(db, asked, now, async (tx, { team, open, work }) => {
    if (!open.retro) return no(409, "You can close a sprint from an hour before its last class.");
    const left = work?.features.filter(({ done }) => !done).map(({ number }) => number) ?? [];
    const data = { closedById: actorId, closedAt: now, featuresAll: work?.features.length ?? null, featuresDone: work ? work.features.length - left.length : null, featuresLeft: left };
    await tx.teamSprint.upsert({ where: { teamId_sprint: { teamId, sprint } }, update: data, create: { teamId, sprint, ...data } });
    await writeAudit(tx, { actorId, action: "team.sprint_closed", targetType: "team", targetId: teamId, metadata: audited(team, sprint) });
    return { ok: true };
  }, true);
}

/** Opens a closed sprint again. Only for the staff of the team's track. */
export async function reopenSprint(db: Db, { actorId, who, teamId, sprint }: { actorId: string; who: Who; teamId: string; sprint: number }): Promise<SprintResult> {
  const team = await db.team.findUnique({ where: { id: teamId }, select: TEAM });
  if (!team) return no(404, "That team isn't there anymore.");
  if (!can(who, fellowsOf(team.track))) return no(403, OTHER_TEAM);
  return db.$transaction(async (tx: Tx): Promise<SprintResult> => {
    const { count } = await tx.teamSprint.updateMany({ where: { teamId, sprint, closedAt: { not: null } }, data: { closedById: null, closedAt: null, featuresAll: null, featuresDone: null, featuresLeft: [] } });
    if (count === 0) return no(409, "This sprint isn't closed.");
    await writeAudit(tx, { actorId, action: "team.sprint_reopened", targetType: "team", targetId: teamId, metadata: audited(team, sprint) });
    return { ok: true };
  });
}
