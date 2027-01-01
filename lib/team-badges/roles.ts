// Who has which role on a team, each sprint of the semester. The people on the team pick it, and nobody else opens the page. Server only.

import { EARLY } from "../attendance/marks";
import type { Db, Tx } from "../auth/store";
import { writeAudits } from "../admin/write-audit";
import { notDroppedFrom } from "../cohorts/dropped";
import { SEMESTER_NAME, semesterName } from "../semesters";
import { plansOnTeam, type Place } from "./access";
import { sprintWeeks } from "./board";
import type { RolePick } from "./role-pick";
import { isSeat, seatsFor, turnsOf, whyNotSitOut, whyNotStart, whyNotTake, type RolesOf } from "./role-turns";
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
 * `plans` is true from an hour before the class that ends the one before it, until its own last class. Once all of them are over, none is planned.
 */
export async function sprintsNow(db: Db, place: Place & { sectionId: string | null }, now: Date) {
  const { sprints } = TEAM_BADGES[place.track]!;
  const classes = await classesOf(db, place, place.sectionId);
  const all = Array.from({ length: sprints.count }, (_, at) => at + 1).map((sprint) => {
    const weeks = sprintWeeks(sprints, sprint);
    const own = classes.filter((one) => weeks.includes(one.week));
    // Without a class in its last week, the next one ends it. After the last sprint there's none, so then it's the last one it has.
    const ends = classes.find(({ week }) => week >= weeks.at(-1)!) ?? (sprint === sprints.count ? own.at(-1) : undefined);
    return { sprint, weeks, /** Null without a class in its weeks. */ firstClass: own[0]?.startsAt ?? null, /** The class that ends it. Null when there's none yet. */ lastClass: ends?.startsAt ?? null, over: ends !== undefined && ends.startsAt <= now };
  });
  // Each one starts in the class that ends the one before it, and the first one in the last class before its weeks.
  const next = all.findIndex(({ over }) => !over);
  const before = classes.filter(({ week }) => week < sprints.first).at(-1) ?? classes[0];
  const started = next > 0 || (before !== undefined && before.startsAt <= now);
  const coming = started ? next + 1 : next;
  return all.map(({ over, ...one }, at) => {
    const opens = all[at - 1]?.lastClass ?? classes.filter(({ week }) => week < one.weeks[0]!).at(-1)?.startsAt ?? null;
    const is = over ? ("over" as const) : at === next && started ? ("now" as const) : ("ahead" as const);
    // Without a class before it nobody can say when it starts, so then it's the next one.
    return { ...one, is, /** The class where the team plans it. */ opens, plans: is === "now" || (is === "ahead" && at === coming && (opens === null || opens.getTime() - EARLY <= now.getTime())) };
  });
}

type When = Pick<Awaited<ReturnType<typeof sprintsNow>>[number], "sprint" | "is" | "firstClass" | "lastClass">;
type OnePick = { sprint: number; role: string; userId: string; pickedAt: Date };
/** Someone's time on the team, also when they left. */
export type Stay = { userId: string; joinedAt: Date; leftAt: Date | null };
/** Everyone's time on a team. Whoever is dropped from the cohort leaves it with that. */
export async function staysOn(db: Db | Tx, teamId: string, cohortId: string): Promise<Stay[]> {
  const rows = await (db as Db).teamMember.findMany({ where: { teamId }, select: { userId: true, joinedAt: true, leftAt: true, user: { select: { cohortMemberships: { where: { cohortId, droppedAt: { not: null } }, select: { droppedAt: true } } } } } });
  return rows.map(({ user, leftAt, ...row }) => ({ ...row, leftAt: [leftAt, ...user.cohortMemberships.map(({ droppedAt }) => droppedAt)].filter((at) => at !== null).sort((a, b) => a.getTime() - b.getTime())[0] ?? null }));
}
const wasHere = ({ joinedAt, leftAt }: Stay, at: Date) => joinedAt <= at && (leftAt === null || leftAt > at);

/** Whose turn each role is in one sprint, who has them, and what's missing before it can start. `people` are the ones on the team now. */
export function rolesIn(roles: TeamBadgeSet["roles"], sprints: readonly When[], sprint: number, picks: readonly OnePick[], people: readonly { userId: string; name: string }[], stays: readonly Stay[]) {
  const its = new Map(picks.filter((one) => one.sprint === sprint).map(({ role, userId }) => [role, userId]));
  const has = new Map([...its].filter(([role]) => roles.some(({ id }) => id === role)));
  const others = sprints.filter((one) => one.sprint !== sprint).map((one): RolesOf => ({
    sprint: one.sprint,
    out: new Set(picks.filter((pick) => pick.sprint === one.sprint && isSeat(pick.role)).map(({ userId }) => userId)),
    over: one.sprint < sprint,
    // A name that came in after its last class is for the record, and nobody's turn.
    holders: new Map(picks.filter((pick) => pick.sprint === one.sprint && !isSeat(pick.role) && (one.lastClass === null || pick.pickedAt < one.lastClass)).map(({ role, userId }) => [role, userId])),
    there: new Set(stays.filter((stay) => one.firstClass === null || wasHere(stay, one.firstClass)).map(({ userId }) => userId)),
  }));
  const turns = turnsOf(roles.map(({ id }) => id), people.map(({ userId }) => userId), others);
  const named = people.map(({ userId, name }) => ({ id: userId, name }));
  return { has, turns, needs: whyNotStart(turns, roles, named, has), out: whoSitsOut(its, has, roles, people) };
}

/** Who sits a sprint out: whoever the team picked, and once every role has someone, whoever is left. */
function whoSitsOut(its: ReadonlyMap<string, string>, has: ReadonlyMap<string, string>, roles: TeamBadgeSet["roles"], people: readonly { userId: string }[]): { id: string; userId: string | null; /** Nobody picked them. Everyone else has a role. */ byItself: boolean }[] {
  const free = people.map(({ userId }) => userId).filter((userId) => ![...has.values()].includes(userId));
  const seats = seatsFor(people.length, roles.length).map((id) => ({ id, userId: free.includes(its.get(id) ?? "") ? its.get(id)! : null, byItself: false }));
  if (!roles.every(({ id }) => people.some(({ userId }) => userId === has.get(id)))) return seats;
  const left = free.filter((userId) => !seats.some((seat) => seat.userId === userId));
  return seats.map((seat) => (seat.userId === null && left.length > 0 ? { ...seat, userId: left.shift()!, byItself: true } : seat));
}

/**
 * Its first class starts a sprint when every role had someone by then. With one empty it waits for the team, up to an hour before its last class: from then
 * on they look back on it. A pick after its first class says when it started (pickRole), so nothing that changes later stops it again.
 */
export function startedByItself({ sprint, firstClass, lastClass }: When, roles: TeamBadgeSet["roles"], picks: readonly OnePick[], stays: readonly Stay[], now: Date): boolean {
  if (firstClass === null || firstClass > now) return false;
  if (lastClass !== null && lastClass.getTime() - EARLY <= now.getTime()) return true;
  return roles.every(({ id }) => picks.some((pick) => pick.sprint === sprint && pick.role === id && stays.some((stay) => stay.userId === pick.userId && wasHere(stay, firstClass))));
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

/** Picks who has a role or sits out, or nobody. Someone who had another role in that sprint gives it up. Whoever asks has to be on the team now, and it has to be the turn of who they pick (role-turns.ts). */
export async function pickRole(db: Db, { actorId, teamId, sprint, role, member, seen, gives = [] }: RolePick & { actorId: string }, now = new Date()): Promise<PickResult> {
  const team = await db.team.findFirst({ where: { AND: [{ id: teamId }, plansOnTeam(actorId, now)] }, select: { name: true, track: true, semesterId: true, sectionId: true, cohortId: true, semester: { select: { term: true } } } });
  if (!team) return no(404, "You aren't on that team now.");
  const { roles } = TEAM_BADGES[team.track]!;
  const what = roles.find(({ id }) => id === role);
  const sprints = await sprintsNow(db, team, now);
  const when = (what || isSeat(role)) && sprints.find((one) => one.sprint === sprint);
  if (!when) return no(404, "There's no such role or sprint.");

  return db.$transaction(async (tx): Promise<PickResult> => {
    // Two people on the team can pick at once. The second one waits here, and then sees what the first did.
    await tx.$queryRaw`SELECT "id" FROM "teams" WHERE "id" = ${teamId} FOR UPDATE`;
    // They could have left while this waited.
    if ((await tx.teamMember.count({ where: { teamId, userId: actorId, ...here(team.cohortId) } })) === 0) return no(404, "You aren't on that team now.");
    // Finishing it takes the same lock.
    const its = await tx.teamSprint.findUnique({ where: { teamId_sprint: { teamId, sprint } }, select: { startedAt: true, closedAt: true } });
    if (its?.closedAt) return no(409, SPRINT_CLOSED);
    // Or the team lost its project.
    if ((await tx.team.count({ where: { id: teamId, plansHere: true, noProject: false } })) === 0) return no(404, "Your team has no roles on the platform now.");
    const where = { teamId_sprint_role: { teamId, sprint, role } };
    const before = await tx.teamRole.findUnique({ where, select: { userId: true } });
    const members = await tx.teamMember.findMany({ where: { teamId, ...here(team.cohortId) }, select: { id: true, userId: true, user: { select: { name: true } } } });
    const had = before ? (members.find(({ userId }) => userId === before.userId)?.id ?? "left") : null;
    if (had !== seen) return CHANGED;
    if (when.is === "over" && before) return no(409, "That sprint is over, so who had the role stays.");
    const next = member === null ? null : members.find(({ id }) => id === member);
    if (next === undefined) return no(409, "They aren't on the team anymore. The page shows who is now.");
    if ((next?.userId ?? null) === (before?.userId ?? null)) return { ok: true };

    const [picks, stays] = await Promise.all([tx.teamRole.findMany({ where: { teamId }, select: { sprint: true, role: true, userId: true, pickedAt: true } }), staysOn(tx, teamId, team.cohortId)]);
    const people = members.map(({ userId, user }) => ({ userId, name: user.name.trim() || NO_NAME }));
    /** What they give up for it: everyone has one role, or sits out. */
    let freed: string[] = [];
    if (next && when.is !== "over") {
      const { has, turns } = rolesIn(roles, sprints, sprint, picks, people, stays);
      const person = { id: next.userId, name: people.find(({ userId }) => userId === next.userId)!.name };
      const places = seatsFor(people.length, roles.length);
      if (!what && !places.includes(role)) return no(409, "Your team needs everyone in a role, so nobody sits out.");
      freed = picks.filter((one) => one.sprint === sprint && one.userId === next.userId && one.role !== role && (isSeat(one.role) || !what || turns.most === 1)).map((one) => one.role);
      // A place for sitting out that a smaller team doesn't have anymore isn't on any page.
      if (JSON.stringify(freed.filter((one) => !isSeat(one) || places.includes(one)).sort()) !== JSON.stringify([...gives].sort())) return CHANGED;
      const why = what ? whyNotTake(turns, roles, person, what, new Map([...has].filter(([id]) => !freed.includes(id))), people.map(({ userId, name }) => ({ id: userId, name }))) : whyNotSitOut(turns, person);
      if (why) return no(409, why);
    } else if (next && !what) return no(409, "That sprint is over, so who sat out stays.");
    // Once a sprint is on, it stays on, whatever happens to its roles.
    const after = [...picks.filter((one) => one.sprint !== sprint || (one.role !== role && !freed.includes(one.role))), ...(next ? [{ sprint, role, userId: next.userId, pickedAt: now }] : [])];
    const startedAt = its?.startedAt || when.is === "over" || when.firstClass === null || when.firstClass > now ? null : startedByItself(when, roles, picks, stays, now) ? when.firstClass : rolesIn(roles, sprints, sprint, after, people, stays).needs === null ? now : null;
    if (startedAt) await tx.teamSprint.upsert({ where: { teamId_sprint: { teamId, sprint } }, update: { startedAt }, create: { teamId, sprint, startedAt } });

    await tx.teamRole.deleteMany({ where: { teamId, sprint, role: { in: freed } } });
    if (next) await tx.teamRole.upsert({ where, update: { userId: next.userId, pickedAt: now }, create: { teamId, sprint, role, userId: next.userId, pickedAt: now } });
    else await tx.teamRole.delete({ where });
    const entry = (action: string, targetId: string, about: string) => ({ actorId, action, targetType: "user", targetId, metadata: { teamId, team: team.name, cohortId: team.cohortId, term: team.semester.term, track: team.track, role: about, sprint } });
    await writeAudits(tx, [...freed.map((one) => entry("team.role_cleared", next!.userId, one)), entry(next ? "team.role_picked" : "team.role_cleared", next?.userId ?? before!.userId, role)]);
    return { ok: true };
  });
}
