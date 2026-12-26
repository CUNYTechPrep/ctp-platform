// Invites everyone in a CSV upload. The browser reads the file (csv.ts) and
// sends the addresses. No email goes out here: staff choose that separately.

import { emailsWithAccount, type Db } from "../auth/store";
import { ACCOUNT_ROLES, type Role } from "../roles";
import { invitationExpiry, type ImportInput } from "./schema";
import { placementProblem } from "./service";
import { statusWhere } from "./status";

export type ImportResult =
  | {
      ok: true;
      /** Addresses that now have an invitation. */
      invited: string[];
      /** Addresses that already have an account. An invitation would change nothing for them. */
      hasAccount: string[];
      /** Addresses with an invitation that is still open, and its role. It stays as it is. */
      alreadyInvited: { email: string; role: Role }[];
    }
  | { ok: false; message: string };

/** Creates the invitations and their audit rows together, so a failed upload leaves nothing behind. */
export async function importInvitations(db: Db, input: { actorId: string; values: ImportInput; now: Date }): Promise<ImportResult> {
  const { actorId, values, now } = input;
  const { role } = values;
  const emails = [...new Set(values.emails)];
  const cohortId = values.cohortId || null;
  const organizationId = values.organizationId || null;

  const problem = await placementProblem(db, { cohortId, organizationId });
  if (problem) return { ok: false, message: problem };

  const expiresAt = invitationExpiry(now, values.expiresInDays);
  return db.$transaction(async (tx): Promise<ImportResult> => {
    // One upload at a time, so two of the same file can't both invite someone. The lock ends with the transaction.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('invitation-import'))`;
    const hasAccount = await emailsWithAccount(tx, emails);
    const open = await tx.invitation.findMany({
      where: { email: { in: emails }, role: { in: [...ACCOUNT_ROLES] }, ...statusWhere("pending", now) },
      orderBy: { createdAt: "desc" },
      select: { email: true, role: true },
    });
    // Newest first, so the oldest one stays. That is the one a sign-in uses.
    const openRoles = new Map(open.map((invitation) => [invitation.email, invitation.role]));

    const invited = emails.filter((email) => !hasAccount.has(email) && !openRoles.has(email));
    if (invited.length > 0) {
      const rows = await tx.invitation.createManyAndReturn({
        data: invited.map((email) => ({ email, role, cohortId, organizationId, invitedById: actorId, expiresAt })),
        select: { id: true, email: true },
      });
      await tx.auditLog.createMany({
        data: rows.map(({ id, email }) => ({
          actorId,
          action: "invitation.created",
          targetType: "invitation",
          targetId: id,
          metadata: { role, email, githubLogin: null, cohortId, organizationId, expiresAt: expiresAt.toISOString(), source: "csv" },
        })),
      });
    }
    return {
      ok: true,
      invited,
      hasAccount: emails.filter((email) => hasAccount.has(email)),
      alreadyInvited: emails.flatMap((email) => {
        const openRole = openRoles.get(email);
        return openRole && !hasAccount.has(email) ? [{ email, role: openRole }] : [];
      }),
    };
  });
}
