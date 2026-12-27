// Makes someone on staff an Admin again, when nobody on the platform can (scripts/staff/restore-admin.ts).
// Only for whoever has the database's address, so there's no person in the audit entry.

import type { Db } from "../auth/store";
import { STAFF_ACCESS, storedAccess } from "../permissions";
import { rolesOf } from "../roles";
import { tidyAccess } from "./staff-access";
import { writeAudit } from "./write-audit";

export type RestoreResult = { ok: true; name: string; /** False when they were an Admin already. */ changed: boolean } | { ok: false; message: string };

export async function restoreAdmin(db: Db, githubLogin: string, { save }: { save: boolean }): Promise<RestoreResult> {
  return db.$transaction(async (tx): Promise<RestoreResult> => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('staff-access'))::text`;
    const user = await tx.user.findUnique({ where: { githubLogin: githubLogin.trim().replace(/^@/, "").toLowerCase() }, select: { id: true, name: true, role: true, extraRoles: true, status: true, staffAccess: STAFF_ACCESS } });
    if (!user) return { ok: false, message: "No account has this GitHub login." };
    if (user.status !== "ACTIVE") return { ok: false, message: "This account isn't open." };
    if (!rolesOf(user).includes("STAFF")) return { ok: false, message: "They aren't on staff. If nobody on staff can sign in, use BOOTSTRAP_STAFF_GITHUB_LOGINS (docs/auth.md)." };
    const from = storedAccess(user.staffAccess);
    if (from.staffRoles.includes("ADMIN")) return { ok: true, name: user.name, changed: false };
    if (save) {
      const to = tidyAccess({ ...from, staffRoles: [...from.staffRoles, "ADMIN"] });
      await tx.staffAccess.upsert({ where: { userId: user.id }, update: to, create: { userId: user.id, ...to } });
      await writeAudit(tx, { actorId: null, action: "user.staff_access_changed", targetType: "user", targetId: user.id, metadata: { from: [...from.staffRoles, ...from.extraPermissions], to: [...to.staffRoles, ...to.extraPermissions] } });
    }
    return { ok: true, name: user.name, changed: true };
  });
}
