// Reads and changes teams: fellows of one track of a cohort who build a project together (docs/teams.md).
// The staff of the track change them, and its instructors. Every change has its audit entry in the same transaction.
// Server only. The routes check that it's staff, and each change here looks again.

import type { z } from "zod";

import { lockManager, managesTeams, type Manager } from "../admin/managers";
import { NOT_STAFF_NOW } from "../admin/roles";
import { OTHER_TEAM, OTHER_TRACK } from "../admin/scope";
import { writeAudit, writeAudits } from "../admin/write-audit";
import { limitsOf, type CodeUse } from "../ai/code-use";
import { keysOnPartners, ownersToTell, withoutBrought } from "../ai/backend-keys";
import type { Backends, ToldOwner } from "../ai/backends";
import { lastDay, stopped } from "../ai/key-dates";
import type { KeyEnvironment } from "../ai/key-owner";
import type { KeyPart } from "../ai/limit-names";
import type { Db, Tx } from "../auth/store";
import { lockCohort, type CohortPerson, type CohortResult } from "../cohorts/service";
import { isPartner } from "../cohorts/partners";
import { forgetFeaturesOf, forgetRepos, repoOf } from "../github/store";
import { goingOn } from "../going-on";
import { fromColumns, toColumns, type StaffTeamFrom, type TeamChoice, type TeamFrom } from "../pitches/rules";
import { canBeFor, choicesForTeams, fromForFellow, fromForStaff } from "../pitches/team-from";
import { profilesToShow, type PersonToShow } from "../profiles/people-to-show";
import type { Viewer } from "../profiles/visibility";
import { can, fellowsOf, keysFor, TRACKS, type TrackName, type Who } from "../permissions";
import { rolesOf } from "../roles";
import { runningTerm, SEMESTER_NAME, semesterName, termToShow, type TermName, semesterNow } from "../semesters";
import { TRACKS_WITH_BADGES } from "../team-badges/sets";
import { samePartners } from "./shared";
import { loadSharedProjects, type SharedRow } from "./shared-projects";
import { hasProject, unassignedName, type TeamInput, type teamMemberSchema } from "./teams";
import { mayUse, type ModelName } from "../ai/models";

type Reads = Db | Tx;
type By<T> = { actorId: string; now?: Date } & T;

const no = (status: 403 | 404 | 409, message: string) => ({ ok: false, status, message }) as const;
const NO_TEAM = no(404, "There's no such team.");
const NOT_YOURS = no(403, NOT_STAFF_NOW);
const CHANGED = no(409, "Something changed since you opened this page. It shows the latest now, so look again.");

const byName = [{ name: "asc" as const }, { id: "asc" as const }];
const called = ({ name, email }: { name: string; email: string }) => name.trim() || email;

/** A fellow with a place in the cohort, who wasn't dropped. An alum of it still counts. */
const inCohort = (cohortId: string) => ({ role: { in: ["FELLOW" as const, "ALUMNI" as const] }, droppedAt: null, cohortId });

export type TeamPerson = CohortPerson & { since: Date; /** They're still on the team's list, and can't work on it as a fellow. */ is: "dropped" | "alum" | null };
export type TeamKey = { /** Null for someone who doesn't handle the track's keys: they see that there is one, and whether it works. */ routerId: string | null; environment: KeyEnvironment; /** Like "is paused", for them. Null while it works, or when nobody can tell. */ stopped?: string | null; /** An EPL partner owns the model backend it uses. */ partner: boolean };
/** The database says that a team's key always has one. */
const withEnvironment = (keys: { routerId: string; environment: KeyEnvironment | null }[], onPartners: ReadonlySet<string>) => keys.flatMap(({ routerId, environment }): (TeamKey & { routerId: string })[] => (environment ? [{ routerId, environment, partner: onPartners.has(routerId) }] : []));
export type TeamRow = {
  id: string;
  name: string;
  track: TrackName;
  section: { id: string; name: string } | null;
  /** For fellows who do interview prep instead. */
  noProject: boolean;
  project: string;
  projectUrl: string | null;
  repoUrl: string | null;
  /** It plans its sprints here, with roles and standup notes. */
  plansHere: boolean;
  brainstorms: boolean;
  /** The ones that make an issue theirs, in a repo that teams share. */
  repoLabels: string[];
  members: TeamPerson[];
  /** The EPL partners who see it. */
  partners: { id: string; name: string }[];
  /** Earlier stays, the last one first. */
  before: { id: string; name: string; from: Date; to: Date }[];
  /** Only for whoever may change the team. */
  keys: TeamKey[] | null;
  /** What it may make a key for. Only for whoever handles its keys. */
  may?: ModelName[];
  /** What it was drafted for, when that's still there. Only for whoever may change the team. */
  from?: StaffTeamFrom;
};
export type TeamsPage = { cohort: { id: string; slug: string; name: string }; /** The semester whose teams these are. */ term: TermName; running: TermName | null; teams: TeamRow[]; /** Which of its teams are connected, and how. */ shared: SharedRow[]; /** The tracks whose teams the reader may connect. */ connects: TrackName[]; sections: { id: string; name: string; track: TrackName }[]; /** The ones whose teams the reader may change. */ mine: TrackName[]; /** Who can be put on a team, by track. */ people: Partial<Record<TrackName, CohortPerson[]>>; /** The EPL partners of the cohort, for whoever may change a team. */ partners: CohortPerson[]; /** What a team can be for, for whoever may change it. */ choices?: TeamChoice[] };

export async function loadTeams(db: Db, manager: Manager, slug: string, asked: TermName | null, { at = new Date(), readCodeUse }: { at?: Date; /** Asks the router, for someone who sees only whether a key works. */ readCodeUse?: () => Promise<CodeUse> } = {}): Promise<TeamsPage | null> {
  const cohort = await db.cohort.findUnique({ where: { slug }, select: { id: true, slug: true, name: true, semesters: { select: { id: true, term: true, startsOn: true, sections: { orderBy: byName, select: { id: true, name: true, track: true } } } } } });
  if (!cohort) return null;
  const { semesters, ...about } = cohort;
  const term = asked ?? termToShow(semesters, at);
  const semester = semesters.find((one) => one.term === term);
  if (!semester) return null;
  const { id: semesterId, sections } = semester;
  const mine = TRACKS.filter((track) => managesTeams(manager, { semesterId, track }));
  const handles = (track: TrackName) => mine.includes(track) && can(manager, keysFor(track));
  const [shared, teams, places, partners] = await Promise.all([
    loadSharedProjects(db, manager, semesterId),
    db.team.findMany({
      where: { semesterId },
      orderBy: byName,
      select: {
        id: true, name: true, track: true, noProject: true, plansHere: true, brainstorms: true, project: true, projectUrl: true, repoUrl: true, repoLabels: true,
        section: { select: { id: true, name: true } },
        members: { orderBy: [{ user: { name: "asc" } }, { joinedAt: "asc" }], select: { id: true, joinedAt: true, leftAt: true, user: { select: { id: true, name: true, email: true, role: true, extraRoles: true, cohortMemberships: { where: { cohortId: cohort.id }, select: { droppedAt: true } } } } } },
        partners: { orderBy: { place: { user: { name: "asc" } } }, select: { place: { select: { user: { select: { id: true, name: true, email: true } } } } } },
        keys: { orderBy: { createdAt: "asc" }, select: { routerId: true, environment: true } },
        modelGrant: { select: { models: true } },
      },
    }),
    db.cohortMembership.findMany({ where: { ...inCohort(cohort.id), tracks: { some: { semesterId, track: { in: mine } } }, user: { status: { not: "CLOSED" } } }, orderBy: { user: { name: "asc" } }, select: { tracks: { where: { semesterId }, select: { track: true } }, user: { select: { id: true, name: true, email: true } } } }),
    mine.length === 0 ? [] : db.partnerCohort.findMany({ where: { cohortId: cohort.id, user: isPartner() }, orderBy: { user: { name: "asc" } }, select: { user: { select: { id: true, name: true, email: true } } } }),
  ]);
  const choices = mine.length > 0 ? await choicesForTeams(db, { cohortId: cohort.id, semesterId }, mine) : [];
  const from = await fromForStaff(db, teams.filter(({ track }) => mine.includes(track)).map(({ id }) => id));
  const onPartners = await keysOnPartners(db, teams.flatMap(({ track, keys }) => (mine.includes(track) ? keys.map(({ routerId }) => routerId) : [])));
  const use = readCodeUse && teams.some(({ track, keys }) => keys.length > 0 && mine.includes(track) && !handles(track)) ? await readCodeUse() : null;
  const known = new Map(use?.state === "ok" ? [...use.keys, ...use.models].map((key) => [key.id, key]) : []);
  const seen = (track: TrackName, all: ReturnType<typeof withEnvironment>): TeamKey[] =>
    handles(track) ? all : all.map(({ routerId, environment }) => ({ routerId: null, environment, partner: false, stopped: known.has(routerId) ? stopped(known.get(routerId)!, at) : null }));
  return {
    cohort: about,
    term,
    running: runningTerm(semesters, at),
    sections,
    mine,
    shared,
    connects: TRACKS.filter((track) => can(manager, fellowsOf(track))),
    people: Object.fromEntries(mine.map((track) => [track, places.filter((place) => place.tracks[0]?.track === track).map(({ user }) => ({ ...user, name: called(user) }))])),
    partners: partners.map(({ user }) => ({ ...user, name: called(user) })),
    choices,
    teams: teams.map(({ members, keys, partners: linked, modelGrant, ...team }) => {
      const now = members.filter(({ leftAt }) => leftAt === null).map(({ joinedAt, user: { id, name, email, cohortMemberships, ...user } }): TeamPerson => ({ id, name: called({ name, email }), email, since: joinedAt, is: cohortMemberships.some(({ droppedAt }) => droppedAt) ? "dropped" : rolesOf(user).includes("FELLOW") ? null : "alum" }));
      return {
        ...team,
        members: now,
        partners: linked.map(({ place: { user } }) => ({ id: user.id, name: called(user) })),
        before: members.flatMap(({ id, joinedAt, leftAt, user }) => (leftAt ? [{ id, name: called(user), from: joinedAt, to: leftAt }] : [])).sort((a, b) => b.to.getTime() - a.to.getTime()),
        keys: mine.includes(team.track) ? seen(team.track, withEnvironment(keys, onPartners)) : null,
        ...(from.has(team.id) ? { from: from.get(team.id)! } : {}),
        ...(handles(team.track) ? { may: mayUse({ saved: modelGrant?.models ?? null, team: true }) } : {}),
      };
    }),
  };
}

/** The teams of what an instructor teaches now, a page for each cohort. The teams of another track aren't in it, and neither are projects that only those build. */
export async function loadTaughtTeams(db: Db, manager: Manager, readCodeUse: () => Promise<CodeUse>, at = new Date()): Promise<TeamsPage[]> {
  const semesters = await db.semester.findMany({ where: { id: { in: manager.teaches.map(({ semesterId }) => semesterId) } }, orderBy: [{ startsOn: "desc" }, { id: "asc" }], select: { term: true, cohort: { select: { slug: true } } } });
  const pages = await Promise.all(semesters.map(({ term, cohort }) => loadTeams(db, manager, cohort.slug, term, { at, readCodeUse })));
  const taught = <T extends { track: TrackName }>(page: TeamsPage, teams: readonly T[]) => teams.filter(({ track }) => page.mine.includes(track));
  return pages.flatMap((page) => (page ? [{ ...page, teams: taught(page, page.teams), shared: page.shared.filter(({ teams }) => taught(page, teams).length > 0) }] : []));
}

/** Why this person may not give a key to that team, or null. */
export async function teamRefusal(db: Reads, who: Who, teamId: string): Promise<string | null> {
  const team = await db.team.findUnique({ where: { id: teamId }, select: { track: true } });
  // One that isn't there is for linkKey() to answer.
  return team && !can(who, keysFor(team.track)) ? OTHER_TEAM : null;
}

export type OwnTeam = { id: string; name: string; cohort: string; section: string | null; /** Its semester isn't running now. */ past?: true; /** Its sprint plan is on the page about the team. */ plans?: true; /** What it was drafted for, when they may read that. */ from?: TeamFrom; /** What a new team does next. */ next?: NextStep | null; project: string; projectUrl: string | null; repoUrl: string | null; /** Everyone else on it, by name. */ others: PersonToShow[]; /** The EPL partners who see it. */ partners: string[]; /** Its router keys, by what the project uses them for. */ keys: OwnTeamKey[] };
/** `roles` until the first ones are picked. The others are for the first two weeks that someone is on the team: `meet` for one that plans somewhere else, and `prep` for one without a project. */
export type NextStep = "roles" | "meet" | "prep";
const NEW_FOR = 14 * 24 * 60 * 60 * 1000;
function nextStep({ plans, noProject, roles, joinedAt, now }: { plans: boolean; noProject: boolean; /** How many it ever picked. */ roles: number; joinedAt: Date; now: Date }): NextStep | null {
  if (plans) return roles === 0 ? "roles" : null;
  return now.getTime() - joinedAt.getTime() >= NEW_FOR ? null : noProject ? "prep" : "meet";
}
/** What everyone on a team sees of one of its keys. Never the key, its id or its name. */
export type OwnTeamKey = { environment: KeyEnvironment; /** What the team calls it. */ name: string | null; /** It spends the limits of an earlier key in this list, so they're there. */ shares: boolean; /** Like "is paused". Null while it works. */ stopped: string | null; /** Null when the router didn't say. */ lastDay: string | null; /** What it used of each part, by the router. Null when that isn't available. */ parts: KeyPart[] | null; /** Whoever owns the model backend it uses, when that isn't CTP or whoever looks. */ owner: ToldOwner | null; /** It's for a backend that a partner brought, with limits of its own in tokens. */ brought?: true };

type SignedIn = NonNullable<Viewer>;

/** Never the email, because another fellow or a partner reads it. */
const nameOnly = (name: string) => name.trim() || "Someone without a name";

/** The members a teammate or a partner sees: nobody who was dropped from the team's cohort. */
const shownOf = (members: { userId: string; user: { name: string; cohortMemberships: { cohortId: string; droppedAt: Date | null }[] } }[], cohortId: string, people: Awaited<ReturnType<typeof profilesToShow>>): PersonToShow[] =>
  members.filter(({ user }) => !user.cohortMemberships.some((place) => place.cohortId === cohortId && place.droppedAt)).map(({ userId, user }) => ({ name: nameOnly(user.name), profile: null, image: null, ...people.get(userId) }));

/** The teams someone is on, for their own dashboard. None of a cohort they were dropped from. */
export async function teamsOf(db: Db, viewer: SignedIn, readCodeUse: () => Promise<CodeUse>, readBackends: () => Promise<Backends>, now = new Date()): Promise<OwnTeam[]> {
  const { userId } = viewer;
  const rows = await db.teamMember.findMany({
    where: { userId, leftAt: null, team: { cohort: { memberships: { some: { userId, droppedAt: null } } } } },
    orderBy: [{ team: { cohort: { startsOn: { sort: "desc", nulls: "last" } } } }, { team: { semester: { term: "desc" } } }, { team: { name: "asc" } }],
    select: { joinedAt: true, team: { select: { id: true, name: true, cohortId: true, _count: { select: { roles: true } }, keys: { orderBy: [{ environment: "desc" }, { createdAt: "asc" }], select: { routerId: true, environment: true, name: true } }, project: true, projectUrl: true, repoUrl: true, noProject: true, plansHere: true, track: true, semester: { select: SEMESTER_NAME }, section: { select: { name: true } }, partners: { where: { place: seesTeams(now) }, orderBy: { place: { user: { name: "asc" } } }, select: { place: { select: { user: { select: { name: true } } } } } }, members: { where: { leftAt: null, userId: { not: userId }, user: { status: { not: "CLOSED" } } }, orderBy: { user: { name: "asc" } }, select: { userId: true, user: { select: { name: true, cohortMemberships: { select: { cohortId: true, droppedAt: true } } } } } } } } },
  });
  const people = await profilesToShow(db, viewer, rows.flatMap(({ team }) => team.members.map((member) => member.userId)), now);
  const running = rows.length > 0 ? await db.team.findMany({ where: { id: { in: rows.map(({ team }) => team.id) }, semester: semesterNow(now) }, select: { id: true } }) : [];
  const from = await fromForFellow(db, userId, rows.map(({ team }) => team.id));
  // Only for someone whose team has a key, because it can take a moment.
  const use = rows.some(({ team }) => team.keys.length > 0) ? await readCodeUse() : null;
  const known = new Map(use?.state === "ok" ? [...use.keys, ...use.models].map((key) => [key.id, key]) : []);
  const owners = await ownersToTell(db, userId, rows.flatMap(({ team }) => team.keys.map(({ routerId }) => routerId)), readBackends);
  const ours = new Set((await withoutBrought(db, rows.flatMap(({ team }) => team.keys))).map(({ routerId }) => routerId));
  // Only these tracks have the page with the plan.
  const plansOf = ({ plansHere, noProject, track }: { plansHere: boolean; noProject: boolean; track: TrackName }) => plansHere && !noProject && TRACKS_WITH_BADGES.includes(track);
  return rows.map(({ joinedAt, team: { semester, section, members, partners, cohortId, keys, noProject, plansHere, track, _count, ...team } }) => ({
    ...team,
    ...(plansOf({ plansHere, noProject, track }) && { plans: true as const }),
    ...(from.has(team.id) && { from: from.get(team.id)! }),
    next: running.some(({ id }) => id === team.id) ? nextStep({ plans: plansOf({ plansHere, noProject, track }), noProject, roles: _count.roles, joinedAt, now }) : null,
    // The ones that are off are on their page about keys.
    keys: withEnvironment(keys, new Set()).filter(({ routerId }) => known.get(routerId)?.state !== "off").map(({ routerId, environment }, index, all): OwnTeamKey => {
      const key = known.get(routerId);
      const shares = key !== undefined && all.slice(0, index).some((other) => { const before = known.get(other.routerId); return before && limitsOf(before) === limitsOf(key); });
      return { environment, name: keys.find((one) => one.routerId === routerId)?.name ?? null, shares, stopped: key ? stopped(key, now) : null, lastDay: key ? lastDay(key.expires) : null, parts: key?.parts ?? null, ...(ours.has(routerId) ? { owner: owners.get(routerId)?.owner ?? null } : { owner: "PARTNER", brought: true }) };
    }),
    cohort: semesterName(semester),
    section: section?.name ?? null,
    ...(running.some(({ id }) => id === team.id) ? {} : { past: true as const }),
    others: shownOf(members, cohortId, people),
    partners: partners.map(({ place }) => nameOnly(place.user.name)),
  }));
}

/** A place in a cohort that lets its partner see teams: they have the role and an open account, and the cohort isn't over. */
const seesTeams = (now: Date) => ({ user: isPartner(), cohort: goingOn(now) });

/** All that a partner sees of a team. */
export type PartnerTeam = { name: string; cohort: string; project: string; projectUrl: string | null; repoUrl: string | null; /** Who's on it now, by name. */ members: PersonToShow[] };

/** The teams a partner is linked to, for their own page. */
export async function teamsOfPartner(db: Db, viewer: SignedIn, now = new Date()): Promise<PartnerTeam[]> {
  const rows = await db.teamPartner.findMany({
    where: { userId: viewer.userId, place: seesTeams(now) },
    orderBy: [{ team: { semester: { startsOn: "desc" } } }, { team: { name: "asc" } }],
    select: { cohortId: true, team: { select: { name: true, project: true, projectUrl: true, repoUrl: true, semester: { select: SEMESTER_NAME }, members: { where: { leftAt: null, user: { status: { not: "CLOSED" } } }, orderBy: { user: { name: "asc" } }, select: { userId: true, user: { select: { name: true, cohortMemberships: { select: { cohortId: true, droppedAt: true } } } } } } } } },
  });
  const people = await profilesToShow(db, viewer, rows.flatMap(({ team }) => team.members.map((member) => member.userId)), now);
  return rows.map(({ cohortId, team: { semester, members, ...team } }) => ({
    ...team,
    cohort: semesterName(semester),
    members: shownOf(members, cohortId, people),
  }));
}

/** All that anyone with the address sees of a team's project. */
export type PublicProject = { name: string; project: string; projectUrl: string | null; repoUrl: string | null; /** Only who has a public profile, whoever looks. */ people: PersonToShow[] };

/**
 * The public page of a project. It's the same for everyone, signed in or not, so nobody takes a name for public that isn't.
 * Null when there's no such team, or nothing about its project yet.
 */
export async function publicProject(db: Db, teamId: string, now = new Date()): Promise<PublicProject | null> {
  const team = await db.team.findUnique({
    where: { id: teamId },
    select: { name: true, project: true, projectUrl: true, repoUrl: true, cohortId: true, members: { where: { leftAt: null, user: { status: "ACTIVE" } }, orderBy: { user: { name: "asc" } }, select: { userId: true, user: { select: { name: true, cohortMemberships: { select: { cohortId: true, droppedAt: true } } } } } } },
  });
  if (!team || !hasProject(team)) return null;
  const { members, cohortId, ...rest } = team;
  const open = await profilesToShow(db, null, members.map(({ userId }) => userId), now);
  return { ...rest, people: shownOf(members.filter(({ userId }) => open.has(userId)), cohortId, open) };
}

// --- Changes --------------------------------------------------------------------

/** So that nothing of the change is saved. */
class NotAPartner extends Error {}
class SharesWithOthers extends Error {}

/** Adds a team, or changes its name, section, project and who follows it. */
export async function saveTeam(db: Db, { actorId, now = new Date(), id, cohortId, term, track, name: asked, sectionId, ...input }: By<TeamInput>): Promise<CohortResult> {
  return db.$transaction(async (tx): Promise<CohortResult> => {
    const manager = await lockManager(tx, actorId, input.partners ?? [], now);
    if (!manager) return NOT_YOURS;
    // So two teams don't get one name.
    await lockCohort(tx, cohortId);
    const semester = await tx.semester.findUnique({ where: { cohortId_term: { cohortId, term } }, select: { id: true } });
    if (!semester) return no(404, "There's no such cohort.");
    const semesterId = semester.id;
    if (!managesTeams(manager, { semesterId, track })) return no(403, OTHER_TRACK);
    const before = id === null ? null : await tx.team.findUnique({ where: { id }, include: { section: { select: { name: true } } } });
    if (id !== null && (before?.semesterId !== semesterId || before.track !== track)) return NO_TEAM;
    const section = sectionId === null ? null : await tx.section.findFirst({ where: { id: sectionId, semesterId }, select: { name: true } });
    if (sectionId !== null && !section) return CHANGED;
    const noProject = input.noProject ?? before?.noProject ?? false;
    // Nobody loses what they share without somebody saying so.
    const links = id === null ? [] : await tx.sharedProjectTeam.findMany({ where: { teamId: id }, select: { sharedId: true } });
    if (noProject && links.length > 0) return no(409, "This team is connected with other teams. Take it out under Connected teams first.");
    const name = asked || unassignedName((await tx.team.findMany({ where: { semesterId, ...(id === null ? {} : { id: { not: id } }) }, select: { name: true } })).map((team) => team.name));
    // Nothing about a project stays, so it has no public page and no partner who follows it.
    const about = noProject ? { project: "", projectUrl: null, repoUrl: null, repoLabels: [] } : { project: input.project, projectUrl: input.projectUrl || null, ...(input.repoUrl === undefined ? {} : { repoUrl: input.repoUrl || null }), ...(input.repoLabels && { repoLabels: input.repoLabels }) };
    const partners = noProject ? [] : input.partners;
    // An issue's label says whose it is, so in one repo each team needs its own.
    const [repo, labels] = [about.repoUrl === undefined ? before?.repoUrl : about.repoUrl, about.repoLabels ?? before?.repoLabels ?? []];
    // A team of an older semester keeps its repo and its label, also when a team has them now.
    if (repo && labels.length > 0 && (id === null || (await tx.semester.count({ where: { AND: [{ id: semesterId }, semesterNow(now)] } })) > 0)) {
      const sharing = (await tx.team.findMany({ where: { semester: semesterNow(now), repoUrl: { not: null }, ...(id === null ? {} : { id: { not: id } }) }, select: { name: true, repoUrl: true, repoLabels: true } })).filter((one) => repoOf(one.repoUrl!) === repoOf(repo));
      const same = sharing.find((one) => one.repoLabels.some((label) => labels.includes(label.toLowerCase())));
      if (same) return no(409, `${same.name} has the same label in this repo. Each team needs its own there.`);
    }
    const was = fromColumns(before?.pitchId ?? null, before?.choiceId ?? null, false);
    const madeFor = noProject ? null : input.madeFor === undefined ? was : input.madeFor;
    // One it has already can be off the list by now.
    if (madeFor && madeFor !== was && !(await canBeFor(tx, madeFor, { cohortId, semesterId, track }))) return no(409, "What you picked for this team isn't on a list anymore. The page shows the latest now, so pick again.");
    const { pitchId, choiceId } = toColumns(madeFor);
    const had = id === null ? 0 : await tx.teamPartner.count({ where: { teamId: id } });
    const followed = (partners?.length ?? had) > 0;
    // A partner has its own ways, so with its first one a team plans here only when whoever saves says so.
    const plansHere = input.plansHere ?? (followed && had === 0 ? false : undefined);
    const data = { name, sectionId, noProject, pitchId, choiceId, ...about, ...(plansHere !== undefined && { plansHere }) };
    if (await tx.team.findFirst({ where: { semesterId, name: { equals: name, mode: "insensitive" }, ...(id === null ? {} : { id: { not: id } }) }, select: { id: true } })) return no(409, "This semester has a team with that name already.");
    const brainstorms = (input.brainstorms ?? before?.brainstorms ?? false) && (plansHere ?? before?.plansHere ?? true) && !noProject && !followed;
    const team = id === null ? await tx.team.create({ data: { ...data, brainstorms, formSaved: true, cohortId, semesterId, track }, select: { id: true, repoUrl: true } }) : await tx.team.update({ where: { id }, data: { ...data, brainstorms, formSaved: true }, select: { id: true, repoUrl: true } });
    // Only which kind of thing it's for. Its title isn't in the audit log.
    const kind = ({ pitchId: pitch, choiceId: choice }: { pitchId: string | null; choiceId: string | null }) => (pitch ? "for a pitch" : choice ? "for a choice of the voting list" : null);
    const words = (one: { name: string; pitchId: string | null; choiceId: string | null; noProject: boolean; project: string; projectUrl: string | null; repoUrl: string | null; repoLabels: string[]; plansHere: boolean; brainstorms: boolean }, where: string | undefined) => ({ name: one.name, section: where ?? null, ...(one.noProject && { noProject: "no project" }), ...(kind(one) && { madeFor: kind(one) }), project: one.project, projectUrl: one.projectUrl, repoUrl: one.repoUrl, repoLabels: one.repoLabels.join(", ") || null, ...(!one.noProject && { plans: one.plansHere ? "plans on the platform" : "doesn't plan on the platform" }), brainstorm: one.brainstorms ? "has Brainstorm" : null });
    await writeAudit(tx, { actorId, action: before ? "team.changed" : "team.created", targetType: "team", targetId: team.id, metadata: { cohortId, term, track, team: before?.name ?? name, ...(before ? { from: words(before, before.section?.name) } : {}), to: words({ repoUrl: before?.repoUrl ?? null, repoLabels: before?.repoLabels ?? [], plansHere: before?.plansHere ?? true, ...data, brainstorms }, section?.name) } });
    if (partners) {
      const linked = (await tx.teamPartner.findMany({ where: { teamId: team.id }, select: { userId: true } })).map(({ userId }) => userId);
      const [added, gone] = [[...new Set(partners)].filter((userId) => !linked.includes(userId)), linked.filter((userId) => !partners.includes(userId))];
      if ((await tx.partnerCohort.count({ where: { cohortId, userId: { in: added }, user: isPartner() } })) !== added.length) throw new NotAPartner();
      await tx.teamPartner.deleteMany({ where: { teamId: team.id, userId: { in: gone } } });
      await tx.teamPartner.createMany({ data: added.map((userId) => ({ teamId: team.id, userId, cohortId })) });
      if (links.length > 0 && added.length + gone.length > 0) {
        const all = await tx.sharedProject.findMany({ where: { id: { in: links.map(({ sharedId }) => sharedId) } }, select: { teams: { select: { team: { select: { name: true, partners: { select: { userId: true } } } } } } } });
        if (!all.every(({ teams }) => samePartners(teams.map(({ team: one }) => ({ name: one.name, partners: one.partners.map(({ userId }) => userId) }))))) throw new SharesWithOthers();
      }
      const entry = (action: string) => (userId: string) => ({ actorId, action, targetType: "user", targetId: userId, metadata: { teamId: team.id, team: name, cohortId, term, track } });
      await writeAudits(tx, [...added.map(entry("team.partner_added")), ...gone.map(entry("team.partner_removed"))]);
    }
    // Closed sprints have numbers from the repo it had.
    if (before?.repoUrl && (!team.repoUrl || repoOf(team.repoUrl) !== repoOf(before.repoUrl))) await forgetFeaturesOf(tx, [team.id]);
    await forgetRepos(tx, [before?.repoUrl, team.repoUrl]);
    return { ok: true };
  }).catch((error: unknown) => {
    if (error instanceof NotAPartner) return no(409, "Only an EPL partner of this cohort can see one of its teams. The page shows the latest now, so look again.");
    if (error instanceof SharesWithOthers) return no(409, "This team is connected with other teams, and all of them need the same EPL partners. Take it out under Connected teams first.");
    throw error;
  });
}

/** Puts a fellow on a team, or takes them off it. When they were on it stays. */
export async function setTeamMember(db: Db, { actorId, now = new Date(), teamId, userId, member }: By<z.infer<typeof teamMemberSchema>>): Promise<CohortResult> {
  return db.$transaction(async (tx): Promise<CohortResult> => {
    const manager = await lockManager(tx, actorId, [userId], now);
    if (!manager) return NOT_YOURS;
    const team = await tx.team.findUnique({ where: { id: teamId }, select: { name: true, track: true, cohortId: true, semesterId: true, semester: { select: { term: true } } } });
    if (!team) return NO_TEAM;
    if (!managesTeams(manager, team)) return no(403, OTHER_TRACK);
    const { count: on } = member ? { count: await tx.teamMember.count({ where: { teamId, userId, leftAt: null } }) } : await tx.teamMember.updateMany({ where: { teamId, userId, leftAt: null }, data: { leftAt: now } });
    if (member === on > 0) return CHANGED;
    if (member) {
      const place = await tx.cohortMembership.findFirst({ where: { ...inCohort(team.cohortId), userId, tracks: { some: { semesterId: team.semesterId, track: team.track } }, user: { status: { not: "CLOSED" } } }, select: { id: true } });
      if (!place) return no(409, "Only a fellow of this cohort who's in the team's track that semester can be on it.");
      await tx.teamMember.create({ data: { teamId, userId, joinedAt: now } });
    }
    await writeAudit(tx, { actorId, action: member ? "team.member_added" : "team.member_left", targetType: "user", targetId: userId, metadata: { teamId, team: team.name, cohortId: team.cohortId, term: team.semester.term, track: team.track } });
    return { ok: true };
  });
}
