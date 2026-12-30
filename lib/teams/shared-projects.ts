// Reads and changes which teams are connected: for one project they build together, or to review each other's (docs/teams.md). The staff of the track change them, and
// for teams of two tracks that takes someone who is staff of both. Every change has its audit entry in the same transaction.
// Server only. The routes check that it's staff, and each change here looks again.

import { lockManager, type Manager } from "../admin/managers";
import { NOT_STAFF_NOW } from "../admin/roles";
import { canAny, TRACK_FELLOWS } from "../admin/scope";
import { writeAudit } from "../admin/write-audit";
import type { Db, Tx } from "../auth/store";
import { lockCohort, type CohortResult } from "../cohorts/service";
import { can, fellowsOf, type TrackName } from "../permissions";
import { OTHER_PARTNERS, samePartners, type SharedProjectInput } from "./shared";

type Reads = Db | Tx;

const no = (status: 403 | 404 | 409, message: string) => ({ ok: false, status, message }) as const;
const BOTH_TRACKS = "Only someone who's staff of each team's track can change this.";

const TEAMS = { orderBy: [{ name: "asc" as const }, { id: "asc" as const }], select: { id: true, name: true, track: true, partners: { select: { userId: true } } } };
type Row = { name: string; partners: { userId: string }[] };
const works = (teams: readonly Row[]) => samePartners(teams.map(({ name, partners }) => ({ name, partners: partners.map(({ userId }) => userId) })));

export type SharedRow = { id: string; name: string; about: string; teams: { id: string; name: string; track: TrackName }[]; /** Its teams don't have the same EPL partners anymore, so nobody sees anything of the others. */ off: boolean; /** The reader may change it. */ mine: boolean };

const mayChange = (who: Manager, tracks: readonly TrackName[]) => [...new Set(tracks)].every((track) => can(who, fellowsOf(track)));
/** For one without teams, and so without a track. */
const staffOfAny = (who: Manager) => canAny(who, TRACK_FELLOWS);

/** The shared projects of one semester, for the staff's page. */
export async function loadSharedProjects(db: Reads, who: Manager, semesterId: string): Promise<SharedRow[]> {
  const rows = await db.sharedProject.findMany({ where: { semesterId }, orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true, name: true, about: true, teams: TEAMS } });
  return rows.map(({ teams, ...project }) => ({ ...project, teams: teams.map(({ id, name, track }) => ({ id, name, track })), off: !works(teams), mine: teams.length === 0 ? staffOfAny(who) : mayChange(who, teams.map(({ track }) => track)) }));
}

export type SharedWith = { name: string; about: string; /** Every other team in it, by name. */ others: { id: string; name: string }[] };

/** What each of these teams shares now. One that shares with nobody isn't in it. Whoever calls it has checked that the reader is on the team, or may read it. */
export async function sharedWith(db: Reads, teamIds: readonly string[]): Promise<Map<string, SharedWith>> {
  const rows = await db.sharedProject.findMany({ where: { teams: { some: { id: { in: [...teamIds] } } } }, select: { name: true, about: true, teams: TEAMS } });
  return new Map(
    rows.filter(({ teams }) => teams.length > 1 && works(teams)).flatMap(({ teams, ...project }) => teams.filter(({ id }) => teamIds.includes(id)).map((team) => [team.id, { ...project, others: teams.filter(({ id }) => id !== team.id).map(({ id, name }) => ({ id, name })) }] as const)),
  );
}

/** Makes a shared project, or changes its name, its line and its teams. A team that isn't in it anymore stops sharing at once, and nothing of a team is deleted. */
export async function saveSharedProject(db: Db, { actorId, id, cohortId, term, teams: teamIds, stop, was, ...typed }: SharedProjectInput & { actorId: string }): Promise<CohortResult> {
  return db.$transaction(async (tx): Promise<CohortResult> => {
    const manager = await lockManager(tx, actorId, []);
    if (!manager) return no(403, NOT_STAFF_NOW);
    // The same lock as a change of a team, so its partners stay what they are here.
    await lockCohort(tx, cohortId);
    const semester = await tx.semester.findUnique({ where: { cohortId_term: { cohortId, term } }, select: { id: true } });
    if (!semester) return no(404, "There's no such cohort.");
    const semesterId = semester.id;
    const before = id === null ? null : await tx.sharedProject.findUnique({ where: { id }, select: { semesterId: true, name: true, about: true, teams: TEAMS } });
    if (id !== null && before?.semesterId !== semesterId) return no(404, "Those teams aren't connected anymore. The page shows the latest now.");
    const { name, about } = stop && before ? before : typed;
    const teams = await tx.team.findMany({ ...TEAMS, where: { id: { in: teamIds }, semesterId }, select: { ...TEAMS.select, noProject: true, sharedId: true, shared: { select: { name: true } } } });
    if (teams.length !== teamIds.length) return no(409, "One of those teams isn't in this semester. The page shows the latest now, so look again.");
    const tracks = [...new Set([...(before?.teams ?? []), ...teams].map(({ track }) => track))];
    if (tracks.length === 0 ? !staffOfAny(manager) : !mayChange(manager, tracks)) return no(403, BOTH_TRACKS);
    const ids = (all: readonly string[]) => [...all].sort().join(" ");
    if (before && was && ids(was) !== ids(before.teams.map((team) => team.id))) return no(409, "Someone changed its teams since you opened this. Close this window and open it again to see them.");
    const without = teams.find(({ noProject }) => noProject);
    if (without) return no(409, `${without.name} has no project, so it can't be connected with others.`);
    const taken = teams.find(({ sharedId }) => sharedId !== null && sharedId !== id);
    if (taken) return no(409, `${taken.name} is in ${taken.shared!.name} already. A team can only be connected in one place.`);
    if (!works(teams)) return no(409, OTHER_PARTNERS);
    if (await tx.sharedProject.findFirst({ where: { semesterId, name: { equals: name, mode: "insensitive" }, ...(id === null ? {} : { id: { not: id } }) }, select: { id: true } })) return no(409, "This semester has connected teams with that name already.");
    const { id: sharedId } = id === null ? await tx.sharedProject.create({ data: { cohortId, semesterId, name, about }, select: { id: true } }) : await tx.sharedProject.update({ where: { id }, data: { name, about }, select: { id: true } });
    await tx.team.updateMany({ where: { sharedId, id: { notIn: teamIds } }, data: { sharedId: null } });
    await tx.team.updateMany({ where: { id: { in: teamIds } }, data: { sharedId } });
    const words = (one: { name: string; about: string; teams: readonly { name: string }[] }) => ({ name: one.name, about: one.about, teams: one.teams.map((team) => team.name) });
    await writeAudit(tx, { actorId, action: before ? "team.shared_changed" : "team.shared_created", targetType: "shared_project", targetId: sharedId, metadata: { cohortId, term, tracks, shared: before?.name ?? name, ...(before ? { from: words(before) } : {}), to: words({ name, about, teams }) } });
    return { ok: true };
  });
}
