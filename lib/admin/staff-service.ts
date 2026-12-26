// Reads and changes what people on staff may do. Only staff see any of this.

import { z } from "zod";

import type { Db } from "../auth/store";
import { can, EXTRA_PERMISSIONS, fellowsOf, STAFF_ACCESS, STAFF_ROLES, staffOf, storedAccess, type Permission, type StaffAccess, type StaffRole, type TrackName, type Who } from "../permissions";
import { hasRole, rolesOf } from "../roles";
import { lockFor, NOT_STAFF_NOW } from "./roles";
import { accessProblem, sameAccess, tidyAccess } from "./staff-access";

const accessSchema = z.object({ staffRoles: z.array(z.enum(STAFF_ROLES)).max(STAFF_ROLES.length), extraPermissions: z.array(z.enum(EXTRA_PERMISSIONS as [Permission, ...Permission[]])).max(EXTRA_PERMISSIONS.length) }).strict();
/** A change says what the page showed, so nobody undoes a change they haven't seen. */
export const staffAccessSchema = z.object({ userId: z.string().min(1).max(64), from: accessSchema, to: accessSchema }).strict();

export type StaffAccessResult = { ok: true } | { ok: false; status: 403 | 404 | 409; message: string };

export async function changeStaffAccess(db: Db, { actorId, userId, from, to: asked }: { actorId: string; userId: string; from: StaffAccess; to: StaffAccess }): Promise<StaffAccessResult> {
  const to = tidyAccess(asked);
  return db.$transaction(async (tx): Promise<StaffAccessResult> => {
    // One at a time, so two Admins can't both step back and leave nobody.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('staff-access'))::text`;
    // Everyone on staff can give up something of their own. accessProblem says who can do more.
    const actor = await lockFor(tx, ["admin.open"], actorId, [userId]);
    if (!actor) return { ok: false, status: 403, message: NOT_STAFF_NOW };
    const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true, extraRoles: true, staffAccess: STAFF_ACCESS, status: true } });
    if (!user || user.status === "CLOSED") return { ok: false, status: 404, message: "There's no such account." };
    if (!rolesOf(user).includes("STAFF")) return { ok: false, status: 409, message: "They aren't on staff. Give them the Staff role first." };
    const now = storedAccess(user.staffAccess);
    if (!sameAccess(now, from)) return { ok: false, status: 409, message: "Their staff roles changed since you opened this page. It shows the latest now, so look again." };
    if (sameAccess(now, to)) return { ok: false, status: 409, message: "They have this already, so nothing changed." };
    const otherAdmins = await tx.user.count({ where: { id: { not: userId }, status: "ACTIVE", ...hasRole("STAFF"), staffAccess: { staffRoles: { has: "ADMIN" } } } });
    const problem = accessProblem({ actor, from: now, to, isSelf: actorId === userId, otherAdmins });
    if (problem) return { ok: false, status: 403, message: problem };
    await tx.staffAccess.upsert({ where: { userId }, update: to, create: { userId, ...to } });
    await tx.auditLog.create({ data: { actorId, action: "user.staff_access_changed", targetType: "user", targetId: userId, metadata: { from: [...now.staffRoles, ...now.extraPermissions], to: [...to.staffRoles, ...to.extraPermissions] } } });
    return { ok: true };
  });
}

export type StaffPerson = { id: string; name: string; email: string; staffRoles: StaffRole[]; extraPermissions: Permission[] };

/** Everyone on staff whose account is open, by name. */
export async function listStaff(db: Db): Promise<StaffPerson[]> {
  const rows = await db.user.findMany({ where: { ...hasRole("STAFF"), status: "ACTIVE" }, orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true, name: true, email: true, staffAccess: STAFF_ACCESS } });
  return rows.map(({ id, name, email, staffAccess }) => ({ id, name: name.trim() || email, email, ...storedAccess(staffAccess) }));
}

const asWho = (person: StaffAccess): Who => ({ roles: ["STAFF"], staffRoles: person.staffRoles, extraPermissions: person.extraPermissions });

export type TrackStaff = { /** Look after its fellows. */ staff: StaffPerson[]; /** Add and remove its staff. */ managers: StaffPerson[]; /** Could be added. */ others: StaffPerson[] };

export function trackStaff(everyone: StaffPerson[], track: TrackName): TrackStaff {
  const may = (person: StaffPerson, permission: Permission) => can(asWho(person), permission);
  return { staff: everyone.filter((person) => may(person, fellowsOf(track))), managers: everyone.filter((person) => may(person, staffOf(track))), others: everyone.filter((person) => !may(person, fellowsOf(track))) };
}
