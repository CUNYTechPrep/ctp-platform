// Invitation status, derived from its timestamps. Pure, unit tested. The admin
// list filters with statusWhere(), which mirrors invitationStatus().

export const INVITATION_STATUSES = ["pending", "accepted", "revoked", "expired"] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export type InvitationTimes = {
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
};

/** Accepted wins over revoked, revoked over expired. A pending invitation has not expired yet. */
export function invitationStatus(invitation: InvitationTimes, now: Date): InvitationStatus {
  if (invitation.acceptedAt) return "accepted";
  if (invitation.revokedAt) return "revoked";
  if (invitation.expiresAt.getTime() <= now.getTime()) return "expired";
  return "pending";
}

/** Prisma `where` for one status. Same rule as invitationStatus(). */
export function statusWhere(status: InvitationStatus, now: Date) {
  switch (status) {
    case "accepted":
      return { acceptedAt: { not: null } };
    case "revoked":
      return { acceptedAt: null, revokedAt: { not: null } };
    case "expired":
      return { acceptedAt: null, revokedAt: null, expiresAt: { lte: now } };
    case "pending":
      return { acceptedAt: null, revokedAt: null, expiresAt: { gt: now } };
  }
}
