// Planning, starting, looking back on and finishing a team's sprints, and the page with one of them. The people on a team write, the TPM first. The TAs, instructors and staff of its track
// read it, and the staff can open a closed one again. Server only.

import { Prisma } from "../../generated/prisma/client";
import { OTHER_TEAM } from "../admin/scope";
import { writeAudit } from "../admin/write-audit";
import { EARLY } from "../attendance/marks";
import type { Db, Tx } from "../auth/store";
import { takenFromTeam, type TakenIssue } from "../brainstorm/taken";
import { notDroppedFrom } from "../cohorts/dropped";
import { repoOf } from "../github/repo-name";
import { can, fellowsOf, type Who } from "../permissions";
import { NO_NAME } from "../profiles/name";
import { SEMESTER_NAME, semesterName, semesterNow } from "../semesters";
import { isFilledIn, type Standup } from "../standup/notes";
import { loadTeamStandups, openWeeks, standupsOf, type TeamStandup } from "../standup/service";
import { onTeam, plansOnTeam, type Place } from "../team-badges/access";
import { hasRetro, sprintOf, sprintOfNotes } from "../team-badges/board";
import { classesOf } from "../team-badges/classes";
import { countsFrom, loadRepoWork } from "../team-badges/milestones";
import { fromOutside } from "../team-badges/writers";
import { rolesIn, sprintsNow, startedByItself, staysOn, type RoleHolder, type RoleMember } from "../team-badges/roles";
import { TEAM_BADGES } from "../team-badges/sets";
import { clashesOf, nudgeOf, type Nudge, type PlanClashes } from "./clashes";
import { loadTeamWaits } from "./load-timeline";
import type { Opens } from "./pages";
import { keptSizes, sizesToKeep } from "./sizes";
import { allOf, askAtStandup, beforeClosing, featuresOf, NO_RETRO, SPRINT_CLOSED, SPRINT_PARTS, sprintDates, sprintWork, stageOf, type Doer, type NorthStarChange, type SprintFeature, type SprintText, type SprintTextChange, type SprintWork, type Stage, type Written } from "./sprint";

type When = Awaited<ReturnType<typeof sprintsNow>>[number];
export type SprintClosed = { at: Date; by: string | null; /** Null without the GitHub app. */ features: { all: number; done: number; left: number[] } | null };
/** The standup of one class, to read. */
export type WeekNotes = { week: number; people: { name: string; standup: Standup }[] };
export type TeamSprintPage = {
  id: string;
  name: string;
  /** What they build, in the words of staff. */
  project: string;
  /** The team's own sentence. Empty without one. */
  northStar: { text: string; at: string | null };
  cohort: string;
  /** The ones to pick from: finished, on now, or open to plan. And the one on the page. */
  sprints: number[];
  /** The rest. Nobody plans them yet, but the team can pick who has which role. */
  later: { sprint: number; /** Someone wrote a plan for it, from when a team could plan further ahead. */ written: boolean }[];
  /** The one on the page is one of those. `opens` is the class where the team plans it, or null when nobody knows yet. */
  coming: { opens: Date | null } | null;
  sprint: number;
  weeks: number[];
  stage: Stage;
  /** Its first and last class. Null without one. */
  starts: Date | null;
  ends: Date | null;
  /** Its last class has started, so a role that someone had stays theirs. */
  over: boolean;
  /** It's this sprint's turn, so the team can start it before its first class. */
  canStart: boolean;
  /** What has to change with its roles before it can start. Null when nothing does. */
  needs: string | null;
  /** Its first class was already, and it waits for its roles. */
  late: boolean;
  tpm: { name: string; you: boolean } | null;
  /** Who sits it out, one for each person more than there are roles. */
  out: { id: string; holder: RoleHolder | null; /** Nobody picked them. Everyone else has a role. */ byItself: boolean; not: NotNow[] }[];
  roles: { id: string; name: string; not: NotNow[]; holder: RoleHolder | null }[];
  plan: Written | null;
  retro: Written | null;
  /** The team writes one here. The last sprint's is in the homework. */
  hasRetro: boolean;
  /** What the team said it would try, in the retro of the sprint before. */
  tryNow: string | null;
  /** Null without the app on its repo. */
  work: SprintWork | null;
  /** What other teams took out of its Backlog since this sprint started. */
  taken: TakenIssue[];
  /** Features that get in each other's way, of this team or between it and another one of its app. Nothing for a finished sprint. */
  waits: PlanClashes;
  /** While it's planned: everything is due at the last class. */
  nudge: Nudge | null;
  /** Its project is a partner's. The app never goes on a partner's repo, so nothing is missing. */
  partner: boolean;
  /** One question for the next standup, in the sprint that's on. */
  ask: string | null;
  /** The classes of this sprint that had their standup, the newest first. */
  notes: WeekNotes[];
  closed: SprintClosed | null;
  /** What can still be written now, by someone on the team. `retro` is for finishing it too, also without one. */
  open: { plan: boolean; retro: boolean };
  before: string[];
  opens: Opens;
};
/** `linked`: we know their GitHub account, so we can tell which issues they have. */
export type Teammate = RoleMember & { linked: boolean };
export type OwnSprint = TeamSprintPage & { /** Who can be picked for a role. */ people: Teammate[]; /** One class's notes, to write in. Null while there's none to write yet. In a finished sprint they're locked. */ standup: TeamStandup | null };
/** Someone whose turn it isn't for a role, and the sprint where they have it or had it. */
export type NotNow = { member: string | null; name: string; sprint: number; over: boolean };
/** What someone asked for in the address. A week opens its sprint. */
export type Asked = { sprint: number | null; week: number | null };

const BY = { select: { name: true } } as const;
const ROW = { sprint: true, goal: true, away: true, waitsOn: true, plannedAt: true, plannedBy: BY, startedAt: true, wentWell: true, change: true, tryNext: true, retroAt: true, retroBy: BY, closedAt: true, closedBy: BY, featuresAll: true, featuresDone: true, featuresLeft: true, featureSizes: true } as const;
const TEAM = { id: true, name: true, project: true, plansHere: true, noProject: true, northStar: true, northStarAt: true, track: true, semesterId: true, sectionId: true, cohortId: true, repoUrl: true, repoLabels: true, semester: { select: { startsOn: true, ...SEMESTER_NAME } } } as const;
const teamsFor = (db: Db, where: object) => db.team.findMany({ where, orderBy: { name: "asc" }, select: { ...TEAM, partners: { select: { userId: true }, take: 1 }, sprints: { select: ROW }, roles: { select: { sprint: true, role: true, userId: true, pickedAt: true, user: { select: { name: true } } } } } });
type Team = Awaited<ReturnType<typeof teamsFor>>[number];

/** The ones who have an issue, by GitHub's number for their account. */
const whoOf = (people: readonly (Doer & { gitHubIds: readonly string[] })[]) => (assigneeIds: readonly string[]): Doer[] => {
  const on = people.filter(({ gitHubIds }) => gitHubIds.some((id) => assigneeIds.includes(id))).map(({ member, name }) => ({ member, name }));
  return on.length === 0 && assigneeIds.length > 0 ? [{ member: null, name: "Someone else" }] : on;
};
const nameOf = (by: { name: string } | null) => (by ? by.name.trim() || NO_NAME : null);
const here = (cohortId: string) => ({ leftAt: null, user: { AND: [{ status: "ACTIVE" as const }, notDroppedFrom(cohortId)] } });

/** The plan is open from the class where the sprint starts to its last class (sprintsNow). The retro and finishing open an hour before that class, and stay open until someone finishes it. */
function openNow(one: When, closed: boolean, now: Date) {
  return { plan: !closed && one.plans, retro: !closed && one.lastClass !== null && one.lastClass.getTime() - EARLY <= now.getTime() };
}

const DAY = 24 * 60 * 60 * 1000;
/** The one that's on. For the rest of the day after a sprint's last class it's still that one, until it's finished. */
function sprintToOpen(all: readonly When[], isClosed: (sprint: number) => boolean, now: Date): When {
  const justOver = all.find(({ sprint, lastClass }) => lastClass !== null && lastClass <= now && now.getTime() - lastClass.getTime() < DAY && !isClosed(sprint));
  return justOver ?? all.find(({ is }) => is !== "over") ?? all.at(-1)!;
}

async function toPage(db: Db, team: Team, asked: Asked, userId: string | null, now: Date): Promise<TeamSprintPage & { people: Teammate[] }> {
  const [all, classes, stays, members] = await Promise.all([sprintsNow(db, team, now), classesOf(db, team, team.sectionId), staysOn(db, team.id, team.cohortId), db.teamMember.findMany({ where: { teamId: team.id, ...here(team.cohortId) }, orderBy: { user: { name: "asc" } }, select: { id: true, userId: true, user: { select: { name: true, accounts: { where: { providerId: "github" }, select: { accountId: true } } } } } })]);
  const { sprints, roles, standupBy } = TEAM_BADGES[team.track]!;
  const sprintOfWeek = (week: number) => sprintOfNotes(sprints, week);
  const rowOf = (sprint: number) => team.sprints.find((one) => one.sprint === sprint);
  const isClosed = (sprint: number) => Boolean(rowOf(sprint)?.closedAt);
  const wanted = asked.sprint ?? (asked.week === null ? null : sprintOfWeek(asked.week));
  const first = sprintToOpen(all, isClosed, now);
  const one = all.find(({ sprint }) => sprint === wanted) ?? first;
  // After its last class a sprint is on for the rest of that day.
  const isOn = first.is === "now" || (first.is === "over" && now.getTime() - first.lastClass!.getTime() < DAY);
  // In the last class of a sprint they plan the next one, and that's what the pages to plan are for.
  const toPlan = [first, ...all].find((each) => openNow(each, isClosed(each.sprint), now).plan);
  const row = rowOf(one.sprint);
  /** Nobody plans it yet. It has who has which role, and what someone wrote before a team planned one sprint at a time. */
  const coming = one.is === "ahead" && !one.plans;
  const upTo = all.filter(({ is, plans }) => is !== "ahead" || plans).at(-1)?.weeks.at(-1) ?? sprints.first - 1;
  const repo = (await loadRepoWork(db, [team], countsFrom(team.semester, classes))).get(team.id);
  const outside = repo && (await fromOutside(db, repoOf(team.repoUrl!), team.repoLabels, repo.issues.filter(({ closedAt }) => closedAt === null)));
  const work = repo ? sprintWork(repo, one.weeks, classes, now, { outside: outside!, ...(row?.closedAt && { kept: keptSizes(row.featureSizes) }), upTo, leftFrom: (week) => (week < sprints.first ? `Left from Week ${week}` : `Left from Sprint ${sprintOf(sprints, week)}`), who: whoOf(members.map(({ id, user }) => ({ member: id, name: nameOf(user)!, gitHubIds: user.accounts.map(({ accountId }) => accountId) }))) }) : null;
  const stage = stageOf({ startedAt: row?.startedAt ?? null, closedAt: row?.closedAt ?? null }, startedByItself(one, roles, team.roles, stays, now));
  const dates = sprintDates(one.weeks, classes);
  const waits = repo && dates && stage !== "finished" && !coming ? await loadTeamWaits(db, team.id, now) : [];
  const stoodUp = openWeeks(classes, now).filter((week) => sprintOfWeek(week) === one.sprint);
  const notes = await Promise.all(stoodUp.map(async (week): Promise<WeekNotes> => {
    const of = await standupsOf(db, [team.id], week);
    return { week, people: members.map(({ userId: who, user }) => ({ name: nameOf(user)!, standup: of(team.id, who) })) };
  }));
  // Someone who left the team doesn't have the role anymore, and the page says so.
  const holder = (sprint: number, role: string): (RoleHolder & { you: boolean }) | null => {
    const pick = team.roles.find((each) => each.sprint === sprint && each.role === role);
    return pick ? { member: members.find((member) => member.userId === pick.userId)?.id ?? null, name: nameOf(pick.user)!, you: pick.userId === userId } : null;
  };
  const tpm = holder(one.sprint, standupBy);
  const people = members.map(({ userId: who, user }) => ({ userId: who, name: nameOf(user)! }));
  const turns = rolesIn(roles, all, one.sprint, team.roles, people, stays);
  const memberOf = (who: string) => members.find((member) => member.userId === who)?.id ?? null;
  /** Whose turn it isn't. Nobody has to know that once the sprint is over. */
  const notNow = (had: (who: string) => { sprint: number; over: boolean } | null): NotNow[] => (one.is === "over" ? [] : people.flatMap(({ userId: who, name }) => { const before = had(who); return before ? [{ member: memberOf(who), name, ...before }] : []; }));
  /** Someone who was picked for it, and isn't on the team now. */
  const seat = (id: string): RoleHolder | null => { const has = holder(one.sprint, id); return has && { member: has.member, name: has.name }; };
  const after = all.find(({ sprint }) => sprint === one.sprint + 1);
  return {
    id: team.id,
    name: team.name,
    project: team.project,
    northStar: { text: team.northStar, at: team.northStarAt?.toISOString() ?? null },
    cohort: semesterName(team.semester),
    sprints: all.filter(({ sprint, is, plans }) => is !== "ahead" || plans || sprint === one.sprint).map(({ sprint }) => sprint),
    later: all.filter(({ sprint, is, plans }) => is === "ahead" && !plans && sprint !== one.sprint).map(({ sprint }) => ({ sprint, written: Boolean(rowOf(sprint)?.plannedAt) })),
    coming: coming ? { opens: one.opens } : null,
    sprint: one.sprint,
    weeks: one.weeks,
    stage,
    starts: one.firstClass,
    ends: one.lastClass,
    over: one.is === "over",
    canStart: one.is === "now",
    needs: stage === "plan" && !coming ? turns.needs : null,
    late: stage === "plan" && one.firstClass !== null && one.firstClass <= now,
    tpm: tpm?.member ? { name: tpm.name, you: tpm.you } : null,
    // Only who's on the team can pick, so nobody else's page has anything to pick with.
    roles: roles.map(({ id, name }) => { const has = holder(one.sprint, id); return { id, name, holder: has && { member: has.member, name: has.name }, not: notNow((who) => turns.turns.hadIt(who, id)) }; }),
    out: turns.out.map(({ id, userId: who, byItself }) => ({ id, byItself, holder: who === null ? seat(id) : { member: memberOf(who), name: people.find((person) => person.userId === who)!.name }, not: notNow(turns.turns.satOut) })),
    people: members.map(({ id, userId: who, user }) => ({ member: id, name: nameOf(user)!, you: who === userId, linked: user.accounts.length > 0 })),
    plan: row?.plannedAt ? { text: { goal: row.goal, away: row.away, waitsOn: row.waitsOn }, at: row.plannedAt.toISOString(), by: nameOf(row.plannedBy) } : null,
    retro: row?.retroAt ? { text: { wentWell: row.wentWell, change: row.change, tryNext: row.tryNext }, at: row.retroAt.toISOString(), by: nameOf(row.retroBy) } : null,
    hasRetro: hasRetro(sprints, one.sprint),
    tryNow: rowOf(one.sprint - 1)?.tryNext || null,
    work,
    taken: await takenFromTeam(db, team, now),
    waits: dates ? clashesOf(waits, { id: team.id, you: userId !== null }, dates) : { clashes: [], waits: [] },
    nudge: work && stage === "plan" && !coming ? nudgeOf(work.weeks, waits, team.id) : null,
    partner: team.partners.length > 0,
    ask: repo && one.is === "now" ? askAtStandup(repo, classes, now, { from: one.weeks[0]!, upTo }) : null,
    notes,
    closed: row?.closedAt ? { at: row.closedAt, by: nameOf(row.closedBy), features: row.featuresAll === null ? null : { all: row.featuresAll, done: row.featuresDone ?? 0, left: row.featuresLeft } } : null,
    open: openNow(one, isClosed(one.sprint), now),
    opens: { now: isOn ? first.sprint : null, plan: toPlan?.sprint ?? null },
    before: beforeClosing({ left: work ? allOf(work).filter(({ done }) => !done).length : 0, retro: Boolean(row?.retroAt) || !hasRetro(sprints, one.sprint), unwritten: notes.filter(({ week, people }) => one.weeks.includes(week) && people.some(({ standup }) => !isFilledIn(standup))).map(({ week }) => week).reverse(), next: after ? { sprint: after.sprint, goal: Boolean(rowOf(after.sprint)?.goal), tpm: Boolean(holder(after.sprint, standupBy)?.member) } : null }),
  };
}

/** A sprint of every team with a project that someone is on now. */
export async function loadOwnSprints(db: Db, userId: string, asked: Asked, now: Date): Promise<OwnSprint[]> {
  const pages = await Promise.all((await teamsFor(db, plansOnTeam(userId, now))).map((team) => toPage(db, team, asked, userId, now)));
  const standups = new Map<number, TeamStandup[]>();
  const weekOf = ({ notes }: TeamSprintPage) => (notes.find(({ week }) => week === asked.week) ?? notes[0])?.week ?? null;
  for (const week of pages.map(weekOf)) if (week !== null && !standups.has(week)) standups.set(week, await loadTeamStandups(db, userId, week, now));
  return pages.map((page) => ({ ...page, standup: standups.get(weekOf(page) ?? 0)?.find(({ id, week }) => id === page.id && week === weekOf(page)) ?? null }));
}

export type SprintToRead = TeamSprintPage & { /** They're staff of its track, so they can open a closed one again. */ reopens: boolean; /** They may read the staff's notes about it. Nobody who is or was on the team can. */ notesHere: boolean };
/** What someone would pick with is only for the team. */
const hideMember = (holder: RoleHolder | null) => holder && { ...holder, member: holder.member && "on the team" };
/** One team's, for someone who may see who's doing what in these places (workPlaces). Null for any other team, and for one without a project. */
export async function loadSprintToRead(db: Db, places: readonly Place[], who: Who & { id: string }, teamId: string, asked: Asked, now: Date): Promise<SprintToRead | null> {
  if (places.length === 0) return null;
  const [team] = await teamsFor(db, { id: teamId, plansHere: true, noProject: false, OR: places.map(({ semesterId, track }) => ({ semesterId, track })) });
  if (!team) return null;
  const [{ people: _pick, roles, out, work, ...page }, own] = await Promise.all([toPage(db, team, asked, null, now), db.teamMember.count({ where: { teamId, userId: who.id } })]);
  const hideWho = ({ who: on, ...feature }: SprintFeature): SprintFeature => ({ ...feature, who: on.map((one) => ({ ...one, member: null })) });
  return { ...page, work: work && { ...work, weeks: work.weeks.map((week) => ({ ...week, features: week.features.map(hideWho), others: week.others.map(hideWho) })), also: work.also.map((one) => ({ ...one, by: one.by && { ...one.by, member: null } })) }, roles: roles.map((role) => ({ ...role, not: [], holder: hideMember(role.holder) })), out: out.map((seat) => ({ ...seat, not: [], holder: hideMember(seat.holder) })), reopens: can(who, fellowsOf(team.track)), notesHere: own === 0 };
}

/** What anyone on a team sees of another team's sprint. Each part is here by name, so something new about a sprint stays with its team until someone adds it. */
export type SprintBoard = Pick<TeamSprintPage, "id" | "name" | "project" | "cohort" | "sprints" | "sprint" | "opens" | "weeks" | "stage"> & {
  /** Nobody plans it yet. */
  coming: boolean;
  goal: string;
  /** `name` is null while nobody has it, or when they aren't on the team now. */
  roles: { id: string; name: string; holder: string | null }[];
  /** Open ones first. Null when they aren't here: the repo is private, or it doesn't have the app. */
  issues: BoardIssue[] | null;
  isPrivate: boolean;
};
export type BoardIssue = { number: number; title: string; url: string; kind: string | null; week: number; due: Date | null; done: boolean; who: string[] };
export type TeamToPick = { id: string; name: string; /** They're on it now. */ yours: boolean };
export type AnySprint = { teams: TeamToPick[]; /** The team they asked for isn't one of these. The page never says why. */ missing?: boolean; /** For whoever may read the whole plan: all of it, to read. For everyone else the board. Null without a team. */ open: { whole: SprintToRead; /** While they plan it, because the plan only counts them. */ issues: BoardIssue[] | null } | { board: SprintBoard } | null };

/** The issues of a sprint, open ones first. */
const issuesIn = ({ coming, work }: Pick<TeamSprintPage, "coming" | "work">): BoardIssue[] =>
  (coming ? [] : (work?.weeks ?? []).flatMap(({ due, features, others }) => [...features, ...others].map((one): BoardIssue => ({ number: one.number, title: one.title, url: one.url, kind: one.kind ?? null, week: one.week, due, done: one.done, who: one.who.map((who) => who.name) })))).sort((a, b) => Number(a.done) - Number(b.done) || a.week - b.week || a.number - b.number);

function toBoard(page: TeamSprintPage, isPublic: boolean): SprintBoard {
  const { id, name, project, cohort, sprints, sprint, opens, weeks, stage, coming, plan, roles, work } = page;
  return {
    id, name, project, cohort, sprints, sprint, opens, weeks, stage,
    coming: coming !== null,
    goal: coming ? "" : (plan?.text.goal ?? ""),
    roles: coming ? [] : roles.map((role) => ({ id: role.id, name: role.name, holder: role.holder?.member ? role.holder.name : null })),
    issues: work && isPublic ? issuesIn(page) : null,
    isPrivate: work !== null && !isPublic,
  };
}

/** The sprint of one team, and the teams to pick from: theirs first, and the rest from A to Z. `places` is where they may look (sprintPlaces), and `whole` the ones of those where they may read everything (workPlaces). A team with an EPL partner is only there for the latter. */
export async function loadAnySprint(db: Db, { places, whole }: { places: readonly Place[]; whole: readonly Place[] }, who: Who & { id: string }, teamId: string | null, asked: Asked, now: Date): Promise<AnySprint> {
  const at = (some: readonly Place[]) => some.map(({ semesterId, track }) => ({ semesterId, track }));
  const readsAll = ({ semesterId, track }: Place) => whole.some((place) => place.semesterId === semesterId && place.track === track);
  const all = places.length === 0 ? [] : await db.team.findMany({
    where: { plansHere: true, noProject: false, semester: semesterNow(now), OR: [...at(places.filter(readsAll)), ...at(places.filter((place) => !readsAll(place))).map((place) => ({ ...place, partners: { none: {} } }))] },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true, semesterId: true, track: true, repoUrl: true },
  });
  const own = new Set((await db.team.findMany({ where: onTeam(who.id, now), select: { id: true } })).map(({ id }) => id));
  const teams = all.map(({ id, name }) => ({ id, name, yours: own.has(id) })).sort((a, b) => Number(b.yours) - Number(a.yours));
  const team = all.find(({ id }) => id === teamId) ?? all.find(({ id }) => id === teams[0]?.id);
  if (!team) return { teams, open: null };
  // It says the same about a team that isn't there, one that plans somewhere else and one with a partner.
  const missing = teamId !== null && teamId !== team.id && { missing: true };
  if (readsAll(team)) {
    const sprint = await loadSprintToRead(db, [team], who, team.id, asked, now);
    return { teams, ...missing, open: sprint && { whole: { ...sprint, reopens: false }, issues: sprint.stage === "plan" && !sprint.coming && sprint.work ? issuesIn(sprint) : null } };
  }
  const [row] = await teamsFor(db, { id: team.id, plansHere: true, noProject: false, partners: { none: {} } });
  if (!row) return { teams, open: null };
  // Until GitHub said that it's public, it counts as private.
  const isPublic = row.repoUrl !== null && (await db.gitHubRepo.count({ where: { fullName: repoOf(row.repoUrl), private: false } })) > 0;
  return { teams, ...missing, open: { board: toBoard(await toPage(db, row, asked, null, now), isPublic) } };
}

export type SprintResult = { ok: true } | { ok: false; status: 403 | 404 | 409; message: string };
const no = (status: 403 | 404 | 409, message: string) => ({ ok: false, status, message }) as const;
const CLOSED = no(409, SPRINT_CLOSED);

type ByTeam = { actorId: string; teamId: string; sprint: number; standIn: boolean };
/** Checks that someone may write for this sprint now, and does it while nobody else can. */
async function asTeam(db: Db, { actorId, teamId, sprint, standIn }: ByTeam, now: Date, write: (tx: Tx, about: { team: Pick<Team, "id" | "name" | "track" | "cohortId" | "semester">; all: When[]; one: When; open: ReturnType<typeof openNow>; work: SprintWork | null }) => Promise<SprintResult>, withWork = false): Promise<SprintResult> {
  const team = await db.team.findFirst({ where: { AND: [{ id: teamId }, plansOnTeam(actorId, now)] }, select: TEAM });
  if (!team) return no(404, "You aren't on that team now.");
  const all = await sprintsNow(db, team, now);
  const one = all.find((each) => each.sprint === sprint);
  if (!one) return no(404, "There's no such sprint.");
  const classes = withWork ? await classesOf(db, team, team.sectionId) : [];
  const repo = withWork ? (await loadRepoWork(db, [team], countsFrom(team.semester, classes))).get(team.id) : undefined;
  return db.$transaction(async (tx: Tx): Promise<SprintResult> => {
    // Removing an account takes its lock before the team's, so this does too.
    await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${actorId} FOR SHARE`;
    // Two people can write at once. The second one waits here, and then sees what the first did.
    await tx.$queryRaw`SELECT "id" FROM "teams" WHERE "id" = ${teamId} FOR UPDATE`;
    // Staff could have taken its project off, or said that it plans somewhere else, while this waited.
    if ((await tx.team.count({ where: { id: teamId, plansHere: true, noProject: false } })) === 0) return no(404, "Your team doesn't plan on the platform now.");
    const members = await tx.teamMember.findMany({ where: { teamId, ...here(team.cohortId) }, select: { userId: true } });
    // They could have left while this waited.
    if (!members.some(({ userId }) => userId === actorId)) return no(404, "You aren't on that team now.");
    const tpm = standIn ? null : await tx.teamRole.findUnique({ where: { teamId_sprint_role: { teamId, sprint, role: TEAM_BADGES[team.track]!.standupBy } }, select: { userId: true } });
    if (tpm && tpm.userId !== actorId && members.some(({ userId }) => userId === tpm.userId)) return no(409, "Your TPM does this. If they aren't here, say so on the page first.");
    const row = await tx.teamSprint.findUnique({ where: { teamId_sprint: { teamId, sprint } }, select: { closedAt: true } });
    if (row?.closedAt) return CLOSED;
    return write(tx, { team, all, one, open: openNow(one, false, now), work: repo ? sprintWork(repo, one.weeks, classes, now) : null });
  });
}

/** Saves the team's North Star. Anyone on the team can, whoever is TPM, and an empty one takes it away. */
export async function saveNorthStar(db: Db, { actorId, teamId, text, seen }: NorthStarChange & { actorId: string }, now = new Date()): Promise<SprintResult> {
  const theirs = { AND: [{ id: teamId }, plansOnTeam(actorId, now)] };
  if (!(await db.team.findFirst({ where: theirs, select: { id: true } }))) return no(404, "You aren't on that team now.");
  // Only over the version that was on their page. It looks at the team once more, because they could have left since.
  const { count } = await db.team.updateMany({ where: { ...theirs, northStarAt: seen === null ? null : new Date(seen) }, data: { northStar: text, northStarAt: now } });
  return count > 0 ? { ok: true } : no(409, "Someone else changed this since you opened the page. It shows the latest now.");
}

/** Saves the plan or the retro. With every box empty, it's as if nobody wrote it. */
export function saveSprintText(db: Db, change: SprintTextChange & { actorId: string }, now = new Date()): Promise<SprintResult> {
  const { teamId, sprint, actorId, seen } = change;
  return asTeam(db, change, now, async (tx, { team, one, open }) => {
    if (change.part === "retro" && !hasRetro(TEAM_BADGES[team.track]!.sprints, sprint)) return no(409, NO_RETRO);
    if (!open[change.part]) return no(409, change.part === "plan" ? (one.is === "ahead" ? "You plan this sprint in the class where it starts. Until then, ideas go in the Backlog." : "This sprint is over, so its plan stays as it is.") : "The retro opens an hour before the sprint's last class.");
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

/** Starts a sprint, once every role has someone. From then on the page shows the work and not the form. */
export function startSprint(db: Db, asked: ByTeam, now = new Date()): Promise<SprintResult> {
  const { teamId, sprint } = asked;
  return asTeam(db, asked, now, async (tx, { team, all, one }) => {
    if (one.is === "ahead") return no(409, "You can start it once the last class of the sprint before it has begun.");
    const { roles } = TEAM_BADGES[team.track]!;
    const [picks, stays, members, its] = await Promise.all([
      tx.teamRole.findMany({ where: { teamId }, select: { sprint: true, role: true, userId: true, pickedAt: true } }),
      staysOn(tx, teamId, team.cohortId),
      tx.teamMember.findMany({ where: { teamId, ...here(team.cohortId) }, select: { userId: true, user: BY } }),
      tx.teamSprint.findUnique({ where: { teamId_sprint: { teamId, sprint } }, select: { startedAt: true } }),
    ]);
    if (its?.startedAt || startedByItself(one, roles, picks, stays, now)) return { ok: true };
    const { needs } = rolesIn(roles, all, sprint, picks, members.map(({ userId, user }) => ({ userId, name: nameOf(user)! })), stays);
    if (needs) return no(409, needs);
    await tx.teamSprint.upsert({ where: { teamId_sprint: { teamId, sprint } }, update: {}, create: { teamId, sprint } });
    // Two people can press it. The first time stays.
    await tx.teamSprint.updateMany({ where: { teamId, sprint, startedAt: null }, data: { startedAt: now } });
    return { ok: true };
  });
}

/** Finishes a sprint, and keeps how much of it was done. What's written about it can't change after that, and neither can its roles (pickRole) and its standup notes (saveStandup). */
export function closeSprint(db: Db, asked: ByTeam & { /** What they looked at, so nobody locks words that they didn't see. */ retro?: SprintText<"retro"> }, now = new Date()): Promise<SprintResult> {
  const { teamId, sprint, actorId } = asked;
  return asTeam(db, asked, now, async (tx, { team, open, work }) => {
    if (!open.retro) return no(409, "You can finish a sprint from an hour before its last class.");
    const its = await tx.teamSprint.findUnique({ where: { teamId_sprint: { teamId, sprint } }, select: { wentWell: true, change: true, tryNext: true } });
    if (asked.retro && SPRINT_PARTS.retro.some(({ id }) => asked.retro![id] !== (its?.[id] ?? ""))) return no(409, "Someone on your team changed the retro meanwhile. Look at it first, and then finish.");
    const features = work && featuresOf(work);
    const left = features?.filter(({ done }) => !done).map(({ number }) => number) ?? [];
    const data = { closedById: actorId, closedAt: now, featuresAll: features?.length ?? null, featuresDone: features ? features.length - left.length : null, featuresLeft: left, featureSizes: work ? sizesToKeep(allOf(work)) : Prisma.DbNull };
    await tx.teamSprint.upsert({ where: { teamId_sprint: { teamId, sprint } }, update: data, create: { teamId, sprint, ...data } });
    await writeAudit(tx, { actorId, action: "team.sprint_closed", targetType: "team", targetId: teamId, metadata: audited(team, sprint) });
    return { ok: true };
  }, true);
}

/** Opens a finished sprint again. Only for the staff of the team's track. */
export async function reopenSprint(db: Db, { actorId, who, teamId, sprint }: { actorId: string; who: Who; teamId: string; sprint: number }): Promise<SprintResult> {
  const team = await db.team.findUnique({ where: { id: teamId }, select: TEAM });
  if (!team?.plansHere || team.noProject) return no(404, "That team isn't there anymore, or it doesn't plan on the platform.");
  if (!can(who, fellowsOf(team.track))) return no(403, OTHER_TEAM);
  return db.$transaction(async (tx: Tx): Promise<SprintResult> => {
    const { count } = await tx.teamSprint.updateMany({ where: { teamId, sprint, closedAt: { not: null }, team: { plansHere: true, noProject: false } }, data: { closedById: null, closedAt: null, featuresAll: null, featuresDone: null, featuresLeft: [], featureSizes: Prisma.DbNull } });
    if (count === 0) return no(409, "This sprint isn't finished.");
    await writeAudit(tx, { actorId, action: "team.sprint_reopened", targetType: "team", targetId: teamId, metadata: audited(team, sprint) });
    return { ok: true };
  });
}
