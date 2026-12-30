// Staff invitation database access. Every write runs in a transaction with its
// AuditLog row, so an invitation can never be created or revoked without a trail.
// Callers check the actor is STAFF (route handlers do this before calling here).

import { gitHubProblem, type FindGitHubAccount, type GitHubAccount } from "../auth/github-account";
import type { Prisma } from "../../generated/prisma/client";
import { GRANT, SENDER, grantRefusal, senderMayGive, type Grant } from "../admin/scope";
import { emailsWithAccount, forGitHubAccount, hasAccount, type Db } from "../auth/store";
import type { Who } from "../permissions";
import { rolesOf, type Role } from "../roles";
import { placementProblem } from "./placement";
import { checkInvitationTarget } from "./policy";
import { invitationExpiry, normalizeEmailInput, normalizeGithubInput, type InvitationInput } from "./schema";
import { invitationStatus, statusWhere, type InvitationStatus } from "./status";
import { storedTeaching, TEACHING, type Teaching } from "../teaching";
import { extrasOf, grantInAudit, isEmpty, storedExtras, type GrantExtras } from "./extras";
import { writeAudit } from "../admin/write-audit";

export const INVITATION_PAGE_SIZE = 25;

export type InvitationView = {
  id: string;
  email: string | null;
  githubLogin: string | null;
  role: Role;
  /** What goes with the role. */
  extras: GrantExtras;
  status: InvitationStatus;
  /** Whoever sent it could still give this role, so it lets someone in while it's open. */
  works: boolean;
  cohort: { name: string; slug: string } | null;
  organization: { name: string } | null;
  invitedBy: string;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
};

const CLOSED_ACCOUNT = "This person's account was removed, so an invitation wouldn't let them in. It's on the People page, under Closed.";

export type CreateInvitationResult =
  | { ok: true; invitation: InvitationView; warnings: string[]; /** Who has the GitHub login, so staff can see that it's the right person. */ gitHub: GitHubAccount | null }
  | { ok: false; status: 400 | 404 | 409 | 422 | 503; message: string; errors?: string[]; account?: AccountFound; field?: "githubLogin" };

/** Someone an invitation would be for who has an account already. They get the role added to it instead. */
export type AccountFound = { id: string; name: string; email: string; roles: Role[]; teaching: Teaching; suspended: boolean };

/** The accounts with this email or this GitHub account: none, one, or two when they belong to different people. */
async function findAccounts(db: Db, { email, gitHub }: { email: string | null; gitHub: GitHubAccount | null }): Promise<(AccountFound & { closed: boolean })[]> {
  const rows = await db.user.findMany({
    where: { AND: [hasAccount, { OR: [...(email ? [{ email }] : []), ...(gitHub ? [{ githubLogin: gitHub.login }, { accounts: { some: { providerId: "github", accountId: gitHub.id } } }] : [])] }] },
    select: { id: true, name: true, email: true, role: true, extraRoles: true, status: true, teachingTracks: TEACHING },
  });
  return rows.map(({ role, extraRoles, status, teachingTracks, ...account }) => ({ ...account, roles: rolesOf({ role, extraRoles }), teaching: storedTeaching(rolesOf({ role, extraRoles }), teachingTracks), suspended: status !== "ACTIVE", closed: status === "CLOSED" }));
}

/**
 * Creates an invitation and its audit row. Blocking problems (a sign-in method
 * the role cannot use, an unknown cohort or organization) stop the create.
 * Soft problems come back as warnings and the invitation is still created. For someone
 * who has an account there is no invitation: the answer names the account, and the
 * page offers to add the role to it (lib/admin/roles.ts).
 */
export async function createInvitation(
  db: Db,
  input: { actorId: string; values: InvitationInput; now: Date; findGitHub: FindGitHubAccount },
): Promise<CreateInvitationResult> {
  const { actorId, values, now, findGitHub } = input;
  const email = normalizeEmailInput(values.email);
  const githubLogin = normalizeGithubInput(values.githubLogin);
  const cohortId = values.cohortId === "" ? null : values.cohortId;
  const organizationId = values.organizationId === "" ? null : values.organizationId;

  const check = checkInvitationTarget({ role: values.role, email, githubLogin });
  if (check.errors.length > 0) {
    return { ok: false, status: 400, message: check.errors[0] ?? "This invitation cannot be created.", errors: check.errors };
  }

  const problem = await placementProblem(db, { role: values.role, cohortId, organizationId });
  if (problem) return { ok: false, status: 400, message: problem };

  const found = githubLogin ? await findGitHub(githubLogin) : null;
  if (githubLogin && found && !found.ok) return { ok: false, status: found.reason === "missing" ? 422 : 503, message: gitHubProblem(githubLogin, found.reason), field: "githubLogin" };
  const gitHub = found?.ok ? found.account : null;

  const accounts = await findAccounts(db, { email, gitHub });
  if (accounts.some(({ closed }) => closed)) return { ok: false, status: 409, message: CLOSED_ACCOUNT };
  if (accounts.length > 1) return { ok: false, status: 409, message: "This email and this GitHub login belong to two different accounts. Use one of them." };
  if (accounts[0]) {
    const { closed: _, ...account } = accounts[0];
    return { ok: false, status: 409, message: "This person has an account already.", account };
  }

  const warnings = [...check.warnings];
  if (email) {
    const duplicate = await db.invitation.findFirst({
      where: { email, ...statusWhere("pending", now) },
      select: { id: true },
    });
    if (duplicate) warnings.push("A pending invitation already exists for this email address.");
  }
  if (gitHub) {
    const duplicate = await db.invitation.findFirst({
      where: { AND: [statusWhere("pending", now), { OR: forGitHubAccount({ githubLogin, githubIds: [gitHub.id] }) }] },
      select: { id: true },
    });
    if (duplicate) warnings.push("A pending invitation already exists for this GitHub login.");
  }

  const extras = extrasOf(values);
  const expiresAt = invitationExpiry(now, values.expiresInDays);
  const created = await db.$transaction(async (tx) => {
    const row = await tx.invitation.create({
      data: {
        email,
        githubLogin,
        githubId: gitHub?.id ?? null,
        role: values.role,
        cohortId,
        organizationId,
        invitedById: actorId,
        expiresAt,
        ...extras,
      },
      include: { cohort: { select: { name: true, slug: true } }, organization: { select: { name: true } }, invitedBy: SENDER },
    });
    await writeAudit(tx, {
      actorId,
      action: "invitation.created",
      targetType: "invitation",
      targetId: row.id,
      metadata: {
        role: row.role,
        email,
        githubLogin,
        githubId: gitHub?.id ?? null,
        cohortId,
        organizationId,
        expiresAt: expiresAt.toISOString(),
        ...(isEmpty(extras) ? {} : { gives: grantInAudit(extras) }),
      },
    });
    return row;
  });

  return {
    ok: true,
    warnings,
    gitHub,
    invitation: toView(created, now),
  };
}

type InvitationRecord = Grant & {
  id: string;
  email: string | null;
  githubLogin: string | null;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  cohort: { name: string; slug: string } | null;
  organization: { name: string } | null;
  invitedBy: Prisma.UserGetPayload<typeof SENDER>;
};

function toView(row: InvitationRecord, now: Date): InvitationView {
  return {
    id: row.id,
    email: row.email,
    githubLogin: row.githubLogin,
    role: row.role,
    extras: storedExtras(row),
    status: invitationStatus(row, now),
    works: senderMayGive(row),
    cohort: row.cohort,
    organization: row.organization,
    invitedBy: row.invitedBy.name,
    expiresAt: row.expiresAt,
    acceptedAt: row.acceptedAt,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
  };
}

export type RevokeResult = { ok: true } | { ok: false; status: 404 | 409; message: string };

/** Revokes a pending invitation and writes an audit row. Anything not pending is refused. */
export async function revokeInvitation(db: Db, input: { actorId: string; invitationId: string; now: Date }): Promise<RevokeResult> {
  const { actorId, invitationId, now } = input;
  const invitation = await db.invitation.findUnique({
    where: { id: invitationId },
    select: { id: true, expiresAt: true, acceptedAt: true, revokedAt: true, email: true, githubLogin: true, role: true },
  });
  if (!invitation) return { ok: false, status: 404, message: "That invitation does not exist." };

  const status = invitationStatus(invitation, now);
  if (status !== "pending") {
    return { ok: false, status: 409, message: `Only pending invitations can be revoked. This one is ${status}.` };
  }

  return db.$transaction(async (tx) => {
    // Conditional update: a concurrent accept or revoke makes this count 0.
    const result = await tx.invitation.updateMany({
      where: { id: invitationId, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now },
    });
    if (result.count !== 1) {
      return { ok: false as const, status: 409 as const, message: "This invitation was accepted, revoked or expired just now." };
    }
    await writeAudit(tx, {
      actorId,
      action: "invitation.revoked",
      targetType: "invitation",
      targetId: invitationId,
      metadata: { role: invitation.role, email: invitation.email, githubLogin: invitation.githubLogin },
    });
    return { ok: true as const };
  });
}

const INVITATION_SELECT = {
  id: true,
  email: true,
  githubLogin: true,
  ...GRANT,
  expiresAt: true,
  acceptedAt: true,
  revokedAt: true,
  createdAt: true,
  cohort: { select: { name: true, slug: true } },
  organization: { select: { name: true } },
  invitedBy: SENDER,
} as const;

/** One page of invitations, newest first, optionally only one status, or a part of an email or a GitHub login. */
export async function listInvitations(db: Db, input: { status?: InvitationStatus; q?: string; now: Date; page?: number }) {
  const page = Math.max(1, input.page ?? 1);
  const has = { contains: input.q, mode: "insensitive" as const };
  const where: Prisma.InvitationWhereInput = { AND: [input.status ? statusWhere(input.status, input.now) : {}, input.q ? { OR: [{ email: has }, { githubLogin: has }] } : {}] };
  const [total, rows] = await Promise.all([
    db.invitation.count({ where }),
    db.invitation.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * INVITATION_PAGE_SIZE,
      take: INVITATION_PAGE_SIZE,
      select: INVITATION_SELECT,
    }),
  ]);
  return {
    total,
    page,
    pageSize: INVITATION_PAGE_SIZE,
    rows: rows.map((row) => toView(row, input.now)),
  };
}

/** Cohorts and organizations for the invitation form. */
export async function invitationFormOptions(db: Db) {
  const [cohorts, organizations] = await Promise.all([
    db.cohort.findMany({ orderBy: [{ startsOn: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }], select: { id: true, name: true } }),
    db.organization.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return { cohorts, organizations };
}

export type EmailableInvitation = { id: string; email: string; role: Role; emailedAt: Date | null };

/**
 * Every open invitation with an email address, newest first, and when it was last
 * emailed. People who already have an account are left out, and so is one whose sender can't
 * give that role now: it would do nothing for them. With `who`, only the ones they could have sent.
 */
export async function listEmailableInvitations(db: Db, now: Date, who?: Who): Promise<EmailableInvitation[]> {
  const open = await db.invitation.findMany({
    where: { ...statusWhere("pending", now), email: { not: null } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, email: true, ...GRANT, invitedBy: SENDER },
  });
  const rows = open.filter((row) => senderMayGive(row) && (!who || grantRefusal(who, row) === null));
  const taken = await emailsWithAccount(db, rows.flatMap(({ email }) => email ?? []));
  const sends = await db.auditLog.findMany({
    where: { action: "invitation.emailed", targetType: "invitation", targetId: { in: rows.map((row) => row.id) } },
    orderBy: { createdAt: "asc" },
    select: { targetId: true, createdAt: true },
  });
  // Oldest first, so the last send of each invitation is the one that stays.
  const emailedAt = new Map(sends.map((send) => [send.targetId, send.createdAt]));
  return rows.flatMap(({ id, email, role }) => (email && !taken.has(email) ? [{ id, email, role, emailedAt: emailedAt.get(id) ?? null }] : []));
}
