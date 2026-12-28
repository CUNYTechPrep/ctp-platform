// Writing people's roles. Each function runs inside the caller's transaction,
// with its audit rows. changeRoles() is what the People page and the form for one
// invitation use, and the CSV upload (lib/invitations/import.ts) uses the parts.

import type { Prisma } from "../../generated/prisma/client";
import { endStaffModels } from "../ai/end-staff-models";
import { endOwners } from "../ai/owner-rows";
import type { Db } from "../auth/store";
import { endPartnerCohorts } from "../cohorts/partners";
import { placementProblem } from "../invitations/placement";
import { can, STAFF_ACCESS, storedAccess, type Permission, type Who } from "../permissions";
import { hasRole, rolesOf, storedRoles, type Role } from "../roles";
import { adminsOnly, changeRefusal, mayGiveRole, NOT_THEIRS, PEOPLE_PERMISSIONS } from "./scope";
import { signsOut, roleChangeProblem, sameRoles } from "./role-change";
import { writeAudits } from "./write-audit";

type Tx = Prisma.TransactionClient;
export type RoleSource = "admin" | "csv" | "cohort";

/**
 * Holds these accounts until the transaction ends, so two changes can't cross. Then it
 * looks again whether the person who asks may do this, because someone may just have
 * taken that away. Changes to accounts and to staff roles wait for each other, so the count of
 * Admins is right until the transaction ends. Take the router_keys lock before this one, never after.
 */
export async function lockFor(tx: Tx, permissions: readonly Permission[], actorId: string, userIds: string[]): Promise<Who | null> {
  await lockAccounts(tx, actorId, userIds);
  const who = await loadWho(tx, actorId);
  return who && permissions.some((permission) => can(who, permission)) ? who : null;
}

/** The locks alone, for lib/admin/managers.ts, which asks for something else after them. */
export async function lockAccounts(tx: Tx, actorId: string, userIds: string[]): Promise<void> {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('staff-access'))::text`;
  // In one order, so two of these never wait for each other.
  await tx.$queryRaw`SELECT id FROM users WHERE id = ANY(${[...new Set([actorId, ...userIds])]}) ORDER BY id FOR UPDATE`;
}

/** What someone may do, as it's stored now. Null without an open account. */
export async function loadWho(tx: Tx | Db, userId: string): Promise<Who | null> {
  const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true, extraRoles: true, staffAccess: STAFF_ACCESS, status: true } });
  return user?.status === "ACTIVE" ? { roles: rolesOf(user), ...storedAccess(user.staffAccess) } : null;
}

/** How many Admins there are besides this person. */
export const otherAdmins = (tx: Tx | Db, userId: string): Promise<number> => tx.user.count({ where: { id: { not: userId }, status: "ACTIVE", ...hasRole("STAFF"), staffAccess: { staffRoles: { has: "ADMIN" } } } });

export type RolesWritten = { userId: string; from: readonly Role[]; to: readonly Role[] };

/** Saves new roles. Never touches the status, so a suspended account stays suspended. */
export async function writeRoles(tx: Tx, { actorId, source, note, changes }: { actorId: string; source: RoleSource; note?: string; changes: RolesWritten[] }): Promise<void> {
  // People who end up with the same roles are saved together. An upload can have 500 of them.
  const groups = new Map<string, string[]>();
  for (const { userId, to } of changes) {
    const key = JSON.stringify(storedRoles(to));
    groups.set(key, [...(groups.get(key) ?? []), userId]);
  }
  for (const [key, ids] of groups) await tx.user.updateMany({ where: { id: { in: ids } }, data: JSON.parse(key) as ReturnType<typeof storedRoles> });
  await tx.session.deleteMany({ where: { userId: { in: changes.filter(({ from, to }) => signsOut(from, to)).map(({ userId }) => userId) } } });
  const noPartners = changes.filter(({ to }) => !to.includes("EPL_PARTNER")).map(({ userId }) => userId);
  await endOwners(tx, actorId, { userId: { in: noPartners }, kind: "PARTNER" });
  await endOwners(tx, actorId, { userId: { in: changes.filter(({ to }) => !to.includes("STAFF")).map(({ userId }) => userId) }, kind: "STAFF" });
  await endPartnerCohorts(tx, actorId, noPartners);
  await endStaffModels(tx, actorId, changes.filter(({ from, to }) => from.includes("STAFF") && !to.includes("STAFF")).map(({ userId }) => userId));
  await writeAudits(tx, changes.map(({ userId, from, to }) => ({ actorId, action: "user.roles_changed", targetType: "user", targetId: userId, metadata: { from: [...from], to: [...to], source }, note })));
}

/** Adds people to a cohort and an organization. Whoever is in one already keeps the place they have there. Returns how many were added to either. */
export async function placePeople(tx: Tx, { actorId, userIds, role, cohortId, organizationId }: { actorId: string; userIds: string[]; role: Role; cohortId: string | null; organizationId: string | null }): Promise<number> {
  const added = new Map<string, { cohortId?: string; organizationId?: string }>();
  if (cohortId && userIds.length > 0) {
    const rows = await tx.cohortMembership.createManyAndReturn({ data: userIds.map((userId) => ({ userId, cohortId, role })), skipDuplicates: true, select: { userId: true } });
    for (const { userId } of rows) added.set(userId, { cohortId });
  }
  if (organizationId && userIds.length > 0) {
    const rows = await tx.organizationMembership.createManyAndReturn({ data: userIds.map((userId) => ({ userId, organizationId })), skipDuplicates: true, select: { userId: true } });
    for (const { userId } of rows) added.set(userId, { ...added.get(userId), organizationId });
  }
  await writeAudits(tx, [...added].map(([userId, places]) => ({ actorId, action: "user.placed", targetType: "user", targetId: userId, metadata: { role, ...places } })));
  return added.size;
}

export type RoleChangeResult = { ok: true } | { ok: false; status: 400 | 403 | 404 | 409; message: string };

export const NOT_STAFF_NOW = "Only CTP staff can do this.";

export async function changeRoles(
  db: Db,
  input: { actorId: string; userId: string; from: Role[]; to: Role[]; cohortId?: string; organizationId?: string; source: RoleSource; note?: string },
): Promise<RoleChangeResult> {
  const { actorId, userId, from, to, source, note } = input;
  const cohortId = input.cohortId || null;
  const organizationId = input.organizationId || null;
  // The place is for the role that was just added.
  const role = to.find((each) => !from.includes(each)) ?? (to.length > 0 ? storedRoles(to).role : "FELLOW");
  const wrongPlace = await placementProblem(db, { role, cohortId, organizationId });
  if (wrongPlace) return { ok: false, status: 400, message: wrongPlace };

  return db.$transaction(async (tx): Promise<RoleChangeResult> => {
    const who = await lockFor(tx, PEOPLE_PERMISSIONS, actorId, [userId]);
    if (!who) return { ok: false, status: 403, message: NOT_STAFF_NOW };
    const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true, extraRoles: true, status: true } });
    if (!user) return { ok: false, status: 404, message: "There's no such account." };
    if (user.status === "CLOSED") return { ok: false, status: 409, message: "This account is closed, so its roles stay as they are." };
    const now = rolesOf(user);
    if (!sameRoles(now, from)) return { ok: false, status: 409, message: "Their roles changed since you opened this page. It shows the latest now, so look again." };
    const refusal = changeRefusal(who, { from: now, to, guarded: (await adminsOnly(tx, [userId], new Date())).has(userId) });
    if (refusal) return { ok: false, status: 403, message: refusal };
    const problem = roleChangeProblem({ from: now, to, isSelf: actorId === userId });
    if (problem) return { ok: false, status: 409, message: problem };

    if (now.includes("STAFF") && !to.includes("STAFF")) return { ok: false, status: 409, message: "Look at what they lose with the Staff role first. Reload the page and try again." };

    const changed = !sameRoles(now, to);
    if ((cohortId || organizationId) && !mayGiveRole(who, role)) return { ok: false, status: 403, message: NOT_THEIRS };
    if (changed) await writeRoles(tx, { actorId, source, note, changes: [{ userId, from: now, to }] });
    const placed = await placePeople(tx, { actorId, userIds: [userId], role, cohortId, organizationId });
    if (!changed && placed === 0) return { ok: false, status: 409, message: "They have this already, so nothing changed." };
    return { ok: true };
  });
}
