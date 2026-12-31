// Reads and changes which teams are connected: for one app they build together, or to help each other (docs/teams.md). The staff of the track change them, and
// for teams of two tracks that takes someone who is staff of both. Every change has its audit entry in the same transaction.
// Server only. The routes check that it's staff, and each change here looks again.

import { lockManager, type Manager } from "../admin/managers";
import { NOT_STAFF_NOW } from "../admin/roles";
import { canAny, TRACK_FELLOWS } from "../admin/scope";
import { writeAudit } from "../admin/write-audit";
import type { Db, Tx } from "../auth/store";
import { lockCohort, type CohortResult } from "../cohorts/service";
import type { TeamLinkKind } from "../../generated/prisma/enums";
import { can, fellowsOf, type TrackName } from "../permissions";
import { OTHER_PARTNERS, samePartners, type SharedProjectInput } from "./shared";

type Reads = Db | Tx;

const no = (status: 403 | 404 | 409, message: string) => ({ ok: false, status, message }) as const;
const BOTH_TRACKS = "Only someone who's staff of each team's track can change this.";

const ORDER = [{ name: "asc" as const }, { id: "asc" as const }];
const TEAM = { id: true, name: true, track: true, partners: { select: { userId: true } } } as const;
const TEAMS = { orderBy: [{ team: { name: "asc" as const } }, { teamId: "asc" as const }], select: { team: { select: TEAM } } };
const teamsIn = <T>(rows: readonly { team: T }[]): T[] => rows.map(({ team }) => team);
type Row = { name: string; partners: { userId: string }[] };
const works = (teams: readonly Row[]) => samePartners(teams.map(({ name, partners }) => ({ name, partners: partners.map(({ userId }) => userId) })));

export type SharedRow = { id: string; kind: TeamLinkKind; name: string; about: string; teams: { id: string; name: string; track: TrackName }[]; /** Its teams don't have the same EPL partners anymore, so nobody sees anything of the others. */ off: boolean; /** The reader may change it. */ mine: boolean };

const mayChange = (who: Manager, tracks: readonly TrackName[]) => [...new Set(tracks)].every((track) => can(who, fellowsOf(track)));
/** For one without teams, and so without a track. */
const staffOfAny = (who: Manager) => canAny(who, TRACK_FELLOWS);

/** What's connected in one semester, for the staff's page. The apps come first. */
export async function loadSharedProjects(db: Reads, who: Manager, semesterId: string): Promise<SharedRow[]> {
  const rows = await db.sharedProject.findMany({ where: { semesterId }, orderBy: [{ kind: "asc" }, ...ORDER], select: { id: true, kind: true, name: true, about: true, teams: TEAMS } });
  return rows.map(({ teams: joined, ...project }) => [project, teamsIn(joined)] as const).map(([project, teams]) => ({ ...project, teams: teams.map(({ id, name, track }) => ({ id, name, track })), off: !works(teams), mine: teams.length === 0 ? staffOfAny(who) : mayChange(who, teams.map(({ track }) => track)) }));
}

export type SharedWith = { name: string; about: string; /** Every other team in it, by name. */ others: { id: string; name: string }[] };

/** Only an app has a timeline, waits between its teams, and each other's issues. Teams that help each other get the pull requests to review, and nothing more. */
export type Links = { app: SharedWith | null; help: SharedWith[] };

/** What connects each of these teams with others now, by kind. One that isn't connected isn't in it. Whoever calls it has checked that the reader is on the team, or may read it. */
export async function sharedWith(db: Reads, teamIds: readonly string[]): Promise<Map<string, Links>> {
  const rows = await db.sharedProject.findMany({ where: { teams: { some: { teamId: { in: [...teamIds] } } } }, orderBy: ORDER, select: { kind: true, name: true, about: true, teams: TEAMS } });
  const links = new Map<string, Links>();
  for (const { kind, name, about, teams: joined } of rows) {
    const teams = teamsIn(joined);
    if (teams.length < 2 || !works(teams)) continue;
    for (const { id: own } of teams.filter(({ id }) => teamIds.includes(id))) {
      const others = teams.filter(({ id }) => id !== own).map(({ id, name }) => ({ id, name }));
      const theirs = links.get(own) ?? { app: null, help: [] };
      links.set(own, kind === "APP" ? { ...theirs, app: { name, about, others } } : { ...theirs, help: [...theirs.help, { name, about, others }] });
    }
  }
  return links;
}

/** Connects teams, or changes the kind, the name, the line and the teams. A team that isn't in it anymore stops sharing at once, and nothing of a team is deleted. */
export async function saveSharedProject(db: Db, { actorId, id, cohortId, term, teams: teamIds, stop, was, ...typed }: SharedProjectInput & { actorId: string }): Promise<CohortResult> {
  return db.$transaction(async (tx): Promise<CohortResult> => {
    const manager = await lockManager(tx, actorId, []);
    if (!manager) return no(403, NOT_STAFF_NOW);
    // The same lock as a change of a team, so its partners stay what they are here.
    await lockCohort(tx, cohortId);
    const semester = await tx.semester.findUnique({ where: { cohortId_term: { cohortId, term } }, select: { id: true } });
    if (!semester) return no(404, "There's no such cohort.");
    const semesterId = semester.id;
    const before = id === null ? null : await tx.sharedProject.findUnique({ where: { id }, select: { semesterId: true, kind: true, name: true, about: true, teams: TEAMS } });
    const had = teamsIn(before?.teams ?? []);
    if (id !== null && before?.semesterId !== semesterId) return no(404, "Those teams aren't connected anymore. The page shows the latest now.");
    const { kind, name, about } = stop && before ? before : typed;
    const teams = await tx.team.findMany({ orderBy: ORDER, where: { id: { in: teamIds }, semesterId }, select: { ...TEAM, noProject: true, shared: { where: { app: true }, select: { sharedId: true, shared: { select: { name: true } } } } } });
    if (teams.length !== teamIds.length) return no(409, "One of those teams isn't in this semester. The page shows the latest now, so look again.");
    const tracks = [...new Set([...had, ...teams].map(({ track }) => track))];
    if (tracks.length === 0 ? !staffOfAny(manager) : !mayChange(manager, tracks)) return no(403, BOTH_TRACKS);
    const ids = (all: readonly string[]) => [...all].sort().join(" ");
    if (before && was && ids(was) !== ids(had.map((team) => team.id))) return no(409, "Someone changed its teams since you opened this. Close this window and open it again to see them.");
    const without = teams.find(({ noProject }) => noProject);
    if (without) return no(409, `${without.name} has no project, so it can't be connected with others.`);
    const elsewhere = kind === "HELP" ? [] : teams.flatMap((team) => team.shared.filter((one) => one.sharedId !== id).map(({ shared }) => ({ team: team.name, app: shared.name })));
    if (elsewhere[0]) return no(409, `${elsewhere[0].team} is in ${elsewhere[0].app} already. A team can only be in one app.`);
    if (!works(teams)) return no(409, OTHER_PARTNERS);
    if (await tx.sharedProject.findFirst({ where: { semesterId, name: { equals: name, mode: "insensitive" }, ...(id === null ? {} : { id: { not: id } }) }, select: { id: true } })) return no(409, "This semester has connected teams with that name already.");
    const { id: sharedId } = id === null ? await tx.sharedProject.create({ data: { cohortId, semesterId, kind, name, about }, select: { id: true } }) : await tx.sharedProject.update({ where: { id }, data: { kind, name, about }, select: { id: true } });
    await tx.sharedProjectTeam.deleteMany({ where: { sharedId } });
    await tx.sharedProjectTeam.createMany({ data: teamIds.map((teamId) => ({ sharedId, teamId, semesterId, app: kind === "APP" ? true : null })) });
    const words = (one: { kind: TeamLinkKind; name: string; about: string; teams: readonly { name: string }[] }) => ({ kind: one.kind, name: one.name, about: one.about, teams: one.teams.map((team) => team.name) });
    await writeAudit(tx, { actorId, action: before ? "team.shared_changed" : "team.shared_created", targetType: "shared_project", targetId: sharedId, metadata: { cohortId, term, tracks, shared: before?.name ?? name, ...(before ? { from: words({ ...before, teams: had }) } : {}), to: words({ kind, name, about, teams }) } });
    return { ok: true };
  });
}
