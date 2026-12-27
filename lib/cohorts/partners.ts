// Which cohorts an EPL partner works with (`partner_cohorts`). Being in one shows a partner nothing by itself. It
// limits: of the fellows and teams who use an account they own, a partner sees only the ones of their cohorts, and only a
// fellow or a team of their cohorts can get that account. A cohort that's over doesn't count anymore.
// Server only.

import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import { goingOn } from "../going-on";
import { hasRole, rolesOf } from "../roles";
import { writeAudits } from "../admin/write-audit";

type Reads = Db | Prisma.TransactionClient;

/** A cohort that's going on, with this person as one of its fellows. */
const withFellow = (userId: string, now: Date) => ({ ...goingOn(now), memberships: { some: { userId, role: "FELLOW" as const, droppedAt: null } } });
export const isPartner = () => ({ status: "ACTIVE" as const, ...hasRole("EPL_PARTNER") });

/** The ones among these whom the partner may see by name. */
export async function fellowsOfPartner(db: Reads, partnerId: string, userIds: readonly string[], now: Date): Promise<Set<string>> {
  const rows = await db.cohortMembership.findMany({ where: { userId: { in: [...userIds] }, role: "FELLOW", droppedAt: null, cohort: { ...goingOn(now), partners: { some: { userId: partnerId, user: isPartner() } } } }, select: { userId: true } });
  return new Set(rows.map(({ userId }) => userId));
}

/** The cohorts a partner works with now, for their own page. */
export async function cohortsOfPartner(db: Reads, partnerId: string, now: Date): Promise<string[]> {
  return (await db.partnerCohort.findMany({ where: { userId: partnerId, cohort: goingOn(now) }, orderBy: [{ cohort: { startsOn: { sort: "desc", nulls: "last" } } }, { cohort: { createdAt: "desc" } }], select: { cohort: { select: { name: true } } } })).map(({ cohort }) => cohort.name);
}

/** The accounts among these with an owner who may see this fellow by name. */
export async function accountsThatSee(db: Reads, backends: readonly string[], userId: string, now: Date): Promise<Set<string>> {
  const rows = await db.backendOwner.findMany({ where: { backend: { in: [...backends] }, kind: "PARTNER", user: { ...isPartner(), partnerCohorts: { some: { cohort: withFellow(userId, now) } } } }, select: { backend: true } });
  return new Set(rows.map(({ backend }) => backend));
}

/** Whether this person is a fellow who's in no cohort of the partner who owns the account. A TA or staff isn't in one, and staff decide about them. */
export async function isOffCohort(db: Reads, backend: string, userId: string, now = new Date()): Promise<boolean> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { role: true, extraRoles: true } });
  return user !== null && rolesOf(user).includes("FELLOW") && !(await accountsThatSee(db, [backend], userId, now)).has(backend);
}

/** The teams among these whose name the partner may see: the ones of their cohorts. */
export async function teamsInCohortsOf(db: Reads, partnerId: string, teamIds: readonly string[], now: Date): Promise<Set<string>> {
  const rows = await db.team.findMany({ where: { id: { in: [...teamIds] }, cohort: { ...goingOn(now), partners: { some: { userId: partnerId, user: isPartner() } } } }, select: { id: true } });
  return new Set(rows.map(({ id }) => id));
}

/** Whether this team is in no cohort of the partner who owns the account. */
export async function isTeamOffCohort(db: Reads, backend: string, teamId: string, now = new Date()): Promise<boolean> {
  const owners = { backend, kind: "PARTNER" as const, user: { ...isPartner(), partnerCohorts: { some: { cohort: { ...goingOn(now), teams: { some: { id: teamId } } } } } } };
  return (await db.backendOwner.count({ where: owners })) === 0;
}

/** Ends what links a partner to teams: in one cohort, or all of them. With one entry in the audit log for each team. */
export async function endTeamLinks(tx: Prisma.TransactionClient, actorId: string, where: { userId: string | { in: string[] }; cohortId?: string }): Promise<void> {
  const rows = await tx.teamPartner.findMany({ where, select: { teamId: true, userId: true, team: { select: { name: true, track: true, cohortId: true, semester: { select: { term: true } } } } } });
  if (rows.length === 0) return;
  await tx.teamPartner.deleteMany({ where });
  await writeAudits(tx, rows.map(({ userId, teamId, team: { name, semester, ...team } }) => ({ actorId, action: "team.partner_removed", targetType: "user", targetId: userId, metadata: { ...team, teamId, team: name, term: semester.term } })));
}

/** For whoever isn't an EPL partner anymore, or whose account closes. With one entry in the audit log for each cohort. */
export async function endPartnerCohorts(tx: Prisma.TransactionClient, actorId: string, userIds: readonly string[]): Promise<void> {
  const rows = await tx.partnerCohort.findMany({ where: { userId: { in: [...userIds] } }, select: { userId: true, cohortId: true } });
  if (rows.length === 0) return;
  await endTeamLinks(tx, actorId, { userId: { in: [...userIds] } });
  await tx.partnerCohort.deleteMany({ where: { userId: { in: [...userIds] } } });
  await writeAudits(tx, rows.map(({ userId, cohortId }) => ({ actorId, action: "cohort.partner_removed", targetType: "user", targetId: userId, metadata: { cohortId } })));
}
