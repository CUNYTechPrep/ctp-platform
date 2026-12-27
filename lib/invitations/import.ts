// Takes in everyone in a CSV upload. The browser reads the file (csv.ts) and
// sends the addresses. New people get an invitation. People who have an account get
// the role added to the ones they have, right away. No email goes out here: staff
// choose that separately.
//
// The page asks twice. The first time nothing is saved, and the answer says what would
// happen to each address, and has a fingerprint of that (`seen`). The second time the page sends
// the fingerprint along, and nothing is saved if anything would go differently now.

import { createHash } from "node:crypto";

import { signInNote } from "../admin/role-change";
import { adminsOnly, GRANT, mayGiveRole, PEOPLE_PERMISSIONS, SENDER, senderMayGive } from "../admin/scope";
import { loadWho, lockFor, NOT_STAFF_NOW, placePeople, writeRoles } from "../admin/roles";
import type { Prisma } from "../../generated/prisma/client";
import { canCombine } from "../auth/policy";
import { hasAccount, type Db } from "../auth/store";
import { can } from "../permissions";
import { rolesOf } from "../roles";
import { isTeachingRole } from "../teaching";
import { accountsIn, type ImportRow } from "./import-rows";
import { placementProblem } from "./placement";
import { invitationExpiry, type ImportInput } from "./schema";
import { statusWhere } from "./status";
import { writeAudits } from "../admin/write-audit";

export type ImportResult = { ok: true; saved: boolean; rows: ImportRow[]; seen: string } | { ok: false; status: 400 | 403 | 409; message: string };

const findAccounts = (tx: Prisma.TransactionClient, emails: string[]) =>
  tx.user.findMany({
    where: { email: { in: emails }, ...hasAccount },
    select: { id: true, email: true, name: true, role: true, extraRoles: true, status: true, cohortMemberships: { select: { cohortId: true } }, organizationMemberships: { select: { organizationId: true } } },
  });

/** Saves all of it together with its audit rows, or none of it. */
export async function importPeople(db: Db, input: { actorId: string; values: ImportInput; now: Date }): Promise<ImportResult> {
  const { actorId, values, now } = input;
  const { role } = values;
  const emails = [...new Set(values.emails)];
  const cohortId = values.cohortId || null;
  const organizationId = values.organizationId || null;

  if (isTeachingRole(role)) return { ok: false, status: 400, message: "Invite instructors and TAs one at a time, because each goes with a track." };
  const problem = await placementProblem(db, { role, cohortId, organizationId });
  if (problem) return { ok: false, status: 400, message: problem };

  return db.$transaction(async (tx): Promise<ImportResult> => {
    let who = await loadWho(tx, actorId);
    if (values.seen !== null) {
      // One upload at a time, so two of the same file can't both invite someone. The lock ends with the transaction.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('invitation-import'))`;
      const ids = (await findAccounts(tx, emails)).map(({ id }) => id);
      who = await lockFor(tx, PEOPLE_PERMISSIONS, actorId, ids);
    }
    if (!who || !mayGiveRole(who, role)) return { ok: false, status: 403, message: NOT_STAFF_NOW };
    const accounts = new Map((await findAccounts(tx, emails)).map((account) => [account.email, account]));
    const open = await tx.invitation.findMany({
      where: { email: { in: emails }, ...statusWhere("pending", now) },
      orderBy: { createdAt: "desc" },
      select: { email: true, ...GRANT, invitedBy: SENDER },
    });
    const guarded = can(who, "staff.manage") ? new Set<string>() : await adminsOnly(tx, [...accounts.values()].map(({ id }) => id), now);
    // Newest first, so the oldest one stays. That is the one a sign-in uses. One whose sender can't give that role now doesn't count.
    const openRoles = new Map(open.filter(senderMayGive).map((invitation) => [invitation.email, invitation.role]));

    const rows = emails.map((email): ImportRow => {
      const account = accounts.get(email);
      if (!account) {
        const invited = openRoles.get(email);
        return invited ? { email, will: "nothing", why: "invited", roles: [invited] } : { email, will: "invite" };
      }
      const roles = rolesOf(account);
      const about = { email, name: account.name, roles };
      if (account.status === "CLOSED") return { ...about, will: "nothing", why: "closed" };
      if (guarded.has(account.id)) return { ...about, will: "nothing", why: "admins-only" };
      const suspended = account.status !== "ACTIVE";
      if (!roles.includes(role)) {
        const to = [...roles, role];
        return canCombine(to) ? { ...about, will: "add", suspended, note: signInNote(roles, to, email) } : { ...about, will: "nothing", why: "cannot-combine" };
      }
      const placed = (!cohortId || account.cohortMemberships.some((each) => each.cohortId === cohortId)) && (!organizationId || account.organizationMemberships.some((each) => each.organizationId === organizationId));
      return placed ? { ...about, will: "nothing", why: "has-role" } : { ...about, will: "place", suspended, note: null };
    });
    const seen = createHash("sha256").update(JSON.stringify({ rows, role, cohortId, organizationId })).digest("hex");
    if (values.seen === null) return { ok: true, saved: false, rows, seen };
    if (values.seen !== seen) return { ok: false, status: 409, message: "Something changed for these people since you looked. Check the file again." };

    const changing = accountsIn(rows);
    const invited = rows.filter(({ will }) => will === "invite").map(({ email }) => email);
    if (invited.length > 0) {
      const expiresAt = invitationExpiry(now, values.expiresInDays);
      const created = await tx.invitation.createManyAndReturn({
        data: invited.map((email) => ({ email, role, cohortId, organizationId, invitedById: actorId, expiresAt })),
        select: { id: true, email: true },
      });
      await writeAudits(tx, created.map(({ id, email }) => ({
        actorId,
        action: "invitation.created",
        targetType: "invitation",
        targetId: id,
        metadata: { role, email, githubLogin: null, cohortId, organizationId, expiresAt: expiresAt.toISOString(), source: "csv" },
      })));
    }
    const adding = rows.flatMap((row) => (row.will === "add" ? [{ userId: accounts.get(row.email)!.id, from: row.roles, to: [...row.roles, role] }] : []));
    if (adding.length > 0) await writeRoles(tx, { actorId, source: "csv", changes: adding });
    await placePeople(tx, { actorId, userIds: changing.map((email) => accounts.get(email)!.id), role, cohortId, organizationId });
    return { ok: true, saved: true, rows, seen };
  });
}
