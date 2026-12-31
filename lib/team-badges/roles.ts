// Who has which role on a team, each sprint of the semester. The people on the team pick it, and nobody else opens the page. Server only.

import { EARLY } from "../attendance/marks";
import type { Db } from "../auth/store";
import { writeAudit } from "../admin/write-audit";
import { notDroppedFrom } from "../cohorts/dropped";
import { SEMESTER_NAME, semesterName } from "../semesters";
import { plansOnTeam, type Place } from "./access";
import { sprintWeeks } from "./board";
import type { RolePick } from "./role-pick";
import { classesOf } from "./classes";
import { SPRINT_CLOSED } from "../team-plan/sprint";
import { TEAM_BADGES, type TeamBadgeSet } from "./sets";

const NO_NAME = "Someone without a name";

/** `member` is their stay on the team, so the page has no account ids. */
export type RoleMember = { member: string; name: string; you: boolean };
export type RoleHolder = { /** Null once they aren't on the team anymore. */ member: string | null; name: string };
export type RoleSprint = { sprint: number; weeks: number[]; is: "over" | "now" | "ahead"; /** By the id of the role. */ holders: Record<string, RoleHolder> };
export type TeamRoles = { id: string; name: string; cohort: string; roles: TeamBadgeSet["roles"]; people: RoleMember[]; sprints: RoleSprint[] };

/**
 * Over from the start of its last class, when the team shows its work. A team plans one sprint at a time (docs/adr/2026-12-31-teams-plan-one-sprint.md):
 * `plans` is true from an hour before the class where it starts, which is the last one before its weeks, until its own last class.
 */
export async function sprintsNow(db: Db, place: Place & { sectionId: string | null }, now: Date) {
  const { sprints } = TEAM_BADGES[place.track]!;
  const classes = await classesOf(db, place, place.sectionId);
  const all = Array.from({ length: sprints.count }, (_, at) => at + 1).map((sprint) => {
    const weeks = sprintWeeks(sprints, sprint);
    const last = classes.find((one) => one.week === weeks.at(-1))?.startsAt;
    return { sprint, weeks, /** Null without a class in its weeks. */ firstClass: classes.find((one) => weeks.includes(one.week))?.startsAt ?? null, /** When it ends. Null without that class. */ lastClass: last ?? null, over: last !== undefined && last <= now };
  });
  // Each one starts right after the last class of the week before it, and the first one too.
  const next = all.findIndex(({ over }) => !over);
  const before = classes.filter(({ week }) => week < sprints.first).at(-1) ?? classes[0];
  const started = next > 0 || (before !== undefined && before.startsAt <= now);
  const coming = started ? next + 1 : next;
  return all.map(({ over, ...one }, at) => {
    const opens = classes.filter(({ week }) => week < one.weeks[0]!).at(-1)?.startsAt ?? null;
    const is = over ? ("over" as const) : at === next && started ? ("now" as const) : ("ahead" as const);
    // Without a class before it nobody can say when it starts, so then it's the next one.
    return { ...one, is, /** The class where the team plans it. */ opens, plans: is === "now" || (at === coming && (opens === null || opens.getTime() - EARLY <= now.getTime())) };
  });
}

/** Who can be picked: the people on the team now, without anyone who was dropped or whose account is closed. */
const here = (cohortId: string) => ({ leftAt: null, user: { AND: [{ status: "ACTIVE" as const }, notDroppedFrom(cohortId)] } });

/** The roles of every team someone is on now. */
export async function loadTeamRoles(db: Db, userId: string, now: Date): Promise<TeamRoles[]> {
  const teams = await db.team.findMany({ where: plansOnTeam(userId, now), orderBy: { name: "asc" }, select: { id: true, name: true, track: true, semesterId: true, sectionId: true, cohortId: true, semester: { select: SEMESTER_NAME }, roles: { select: { sprint: true, role: true, userId: true, user: { select: { name: true } } } } } });
  return Promise.all(
    teams.map(async ({ id, name, track, semesterId, sectionId, cohortId, semester, roles }) => {
      const [members, sprints] = await Promise.all([db.teamMember.findMany({ where: { teamId: id, ...here(cohortId) }, orderBy: { user: { name: "asc" } }, select: { id: true, userId: true, user: { select: { name: true } } } }), sprintsNow(db, { semesterId, track, sectionId }, now)]);
      const holderOf = (one: (typeof roles)[number]): RoleHolder => ({ member: members.find((member) => member.userId === one.userId)?.id ?? null, name: one.user.name.trim() || NO_NAME });
      return {
        id,
        name,
        cohort: semesterName(semester),
        roles: TEAM_BADGES[track]!.roles,
        people: members.map((one) => ({ member: one.id, name: one.user.name.trim() || NO_NAME, you: one.userId === userId })),
        sprints: sprints.map(({ firstClass: _starts, lastClass: _ends, opens: _opens, plans: _plans, ...one }) => ({ ...one, holders: Object.fromEntries(roles.filter(({ sprint }) => sprint === one.sprint).map((row) => [row.role, holderOf(row)])) })),
      };
    }),
  );
}

export type PickResult = { ok: true } | { ok: false; status: 404 | 409; message: string };
const no = (status: 404 | 409, message: string) => ({ ok: false, status, message }) as const;
const CHANGED = no(409, "Someone on your team changed this meanwhile. The page shows the latest now.");

/** Picks who has a role, or nobody. Whoever asks has to be on the team now. */
export async function pickRole(db: Db, { actorId, teamId, sprint, role, member, seen }: RolePick & { actorId: string }, now = new Date()): Promise<PickResult> {
  const team = await db.team.findFirst({ where: { AND: [{ id: teamId }, plansOnTeam(actorId, now)] }, select: { name: true, track: true, semesterId: true, sectionId: true, cohortId: true, semester: { select: { term: true } } } });
  if (!team) return no(404, "You aren't on that team now.");
  const when = TEAM_BADGES[team.track]!.roles.some(({ id }) => id === role) ? (await sprintsNow(db, team, now)).find((one) => one.sprint === sprint) : undefined;
  if (!when) return no(404, "There's no such role or sprint.");

  return db.$transaction(async (tx): Promise<PickResult> => {
    // Two people on the team can pick at once. The second one waits here, and then sees what the first did.
    await tx.$queryRaw`SELECT "id" FROM "teams" WHERE "id" = ${teamId} FOR UPDATE`;
    // They could have left while this waited.
    if ((await tx.teamMember.count({ where: { teamId, userId: actorId, ...here(team.cohortId) } })) === 0) return no(404, "You aren't on that team now.");
    // Finishing it takes the same lock.
    if ((await tx.teamSprint.findUnique({ where: { teamId_sprint: { teamId, sprint } }, select: { closedAt: true } }))?.closedAt) return no(409, SPRINT_CLOSED);
    // Or the team lost its project.
    if ((await tx.team.count({ where: { id: teamId, plansHere: true, noProject: false } })) === 0) return no(404, "Your team has no roles on the platform now.");
    const where = { teamId_sprint_role: { teamId, sprint, role } };
    const before = await tx.teamRole.findUnique({ where, select: { userId: true } });
    const members = await tx.teamMember.findMany({ where: { teamId, ...here(team.cohortId) }, select: { id: true, userId: true } });
    const had = before ? (members.find(({ userId }) => userId === before.userId)?.id ?? "left") : null;
    if (had !== seen) return CHANGED;
    if (when.is === "over" && before) return no(409, "That sprint is over, so who had the role stays.");
    const next = member === null ? null : members.find(({ id }) => id === member);
    if (next === undefined) return no(409, "They aren't on the team anymore. The page shows who is now.");
    if ((next?.userId ?? null) === (before?.userId ?? null)) return { ok: true };

    if (next) await tx.teamRole.upsert({ where, update: { userId: next.userId, pickedAt: now }, create: { teamId, sprint, role, userId: next.userId, pickedAt: now } });
    else await tx.teamRole.delete({ where });
    await writeAudit(tx, { actorId, action: next ? "team.role_picked" : "team.role_cleared", targetType: "user", targetId: next?.userId ?? before!.userId, metadata: { teamId, team: team.name, cohortId: team.cohortId, term: team.semester.term, track: team.track, role, sprint } });
    return { ok: true };
  });
}
