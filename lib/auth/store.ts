// Database lookups for sign-in. Every function takes the per-request Prisma
// client from withDb(); nothing here caches a client.

import type { PrismaClient } from "../../generated/prisma/client";
import { GRANT, SENDER, senderMayGive } from "../admin/scope";
import type { Role } from "../roles";
import type { UserStatus } from "./policy";

export type Db = PrismaClient;

export type UserRow = {
  id: string;
  email: string;
  emailVerified: boolean;
  role: Role | null;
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

/** The accounts that nobody is invited to again: they have a role, or staff closed them. */
export const hasAccount = { OR: [{ role: { not: null } }, { status: "CLOSED" as const }] };

/** Which of these addresses have such an account. */
export async function emailsWithAccount(db: Pick<Db, "user">, emails: string[]): Promise<Set<string>> {
  const users = await db.user.findMany({ where: { email: { in: emails }, ...hasAccount }, select: { email: true } });
  return new Set(users.map((user) => user.email));
}

/** The GitHub accounts that this person has signed in with, by their numbers. */
export async function gitHubIdsOf(db: Pick<Db, "account">, userId: string): Promise<string[]> {
  const accounts = await db.account.findMany({ where: { userId, providerId: "github" }, select: { accountId: true } });
  return accounts.map(({ accountId }) => accountId);
}

/** Matches a row that is for this GitHub account. One with a number goes by the number alone, and an older one by the login. */
export const forGitHubAccount = ({ githubLogin, githubIds }: { githubLogin: string | null; githubIds: readonly string[] }) => [
  ...(githubIds.length > 0 ? [{ githubId: { in: [...githubIds] } }] : []),
  ...(githubLogin ? [{ githubLogin, githubId: null }] : []),
];

/** Whether somebody on staff can get in. Staff sign in with GitHub, so one who never did, like a made-up person, doesn't count. */
export async function staffCanSignIn(db: Db): Promise<boolean> {
  const staff = await db.user.findFirst({
    where: { status: "ACTIVE", OR: [{ role: "STAFF" }, { extraRoles: { has: "STAFF" } }], accounts: { some: { providerId: "github" } } },
    select: { id: true },
  });
  return staff !== null;
}

/**
 * The open invitation for this person: not accepted, not revoked, not expired,
 * for a role that comes with an account, and matching the email or the GitHub
 * account. Earliest first when several match. With invitationId, only that one will do.
 * It also has to be from someone who could still give that role.
 */
export async function findOpenInvitation(
  db: Db,
  input: { email: string | null; githubLogin: string | null; githubIds: readonly string[]; now: Date; invitationId?: string | null },
): Promise<InvitationRow | null> {
  const matches = [...(input.email ? [{ email: input.email }] : []), ...forGitHubAccount(input)];
  if (matches.length === 0) return null;
  const open = await db.invitation.findMany({
    where: {
      ...(input.invitationId ? { id: input.invitationId } : {}),
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { gt: input.now },
      OR: matches,
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, ...GRANT, cohortId: true, organizationId: true, invitedBy: SENDER },
  });
  const found = open.find(senderMayGive);
  if (!found) return null;
  return { id: found.id, role: found.role, cohortId: found.cohortId, organizationId: found.organizationId };
}
