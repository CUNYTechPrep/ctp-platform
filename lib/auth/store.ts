// Database lookups for sign-in. Every function takes the per-request Prisma
// client from withDb(); nothing here caches a client.

import type { PrismaClient } from "../../generated/prisma/client";
import { ACCOUNT_ROLES, type Role } from "../roles";
import type { UserStatus } from "./policy";

export type Db = PrismaClient;

export type UserRow = {
  id: string;
  email: string;
  emailVerified: boolean;
  role: Role;
  extraRoles: Role[];
  status: UserStatus;
  githubLogin: string | null;
};

export type InvitationRow = {
  id: string;
  role: Role;
  cohortId: string | null;
  organizationId: string | null;
};

const USER_SELECT = {
  id: true,
  email: true,
  emailVerified: true,
  role: true,
  extraRoles: true,
  status: true,
  githubLogin: true,
} as const;

export async function findUserById(db: Db, id: string): Promise<UserRow | null> {
  return db.user.findUnique({ where: { id }, select: USER_SELECT });
}

export async function findUserByEmail(db: Db, email: string): Promise<UserRow | null> {
  return db.user.findUnique({ where: { email }, select: USER_SELECT });
}

/** A closed account with this GitHub login. A new email at GitHub doesn't open it again. */
export async function findClosedByLogin(db: Db, githubLogin: string): Promise<UserRow | null> {
  return db.user.findFirst({ where: { githubLogin, status: "CLOSED" }, select: USER_SELECT });
}

/** The accounts that nobody is invited to again: they can sign in, or staff closed them. A stored guest or recruiter doesn't count. */
export const hasAccount = { OR: [{ role: { in: [...ACCOUNT_ROLES] } }, { status: "CLOSED" as const }] };

/** Which of these addresses have such an account. */
export async function emailsWithAccount(db: Pick<Db, "user">, emails: string[]): Promise<Set<string>> {
  const users = await db.user.findMany({ where: { email: { in: emails }, ...hasAccount }, select: { email: true } });
  return new Set(users.map((user) => user.email));
}

/**
 * The open invitation for this person: not accepted, not revoked, not expired,
 * for a role that comes with an account, and matching the email or the GitHub
 * login. Earliest first when several match. With invitationId, only that one will do.
 */
export async function findOpenInvitation(
  db: Db,
  input: { email: string | null; githubLogin: string | null; now: Date; invitationId?: string | null },
): Promise<InvitationRow | null> {
  const matches: Array<{ email: string } | { githubLogin: string }> = [];
  if (input.email) matches.push({ email: input.email });
  if (input.githubLogin) matches.push({ githubLogin: input.githubLogin });
  if (matches.length === 0) return null;
  return db.invitation.findFirst({
    where: {
      ...(input.invitationId ? { id: input.invitationId } : {}),
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { gt: input.now },
      role: { in: [...ACCOUNT_ROLES] },
      OR: matches,
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, role: true, cohortId: true, organizationId: true },
  });
}
