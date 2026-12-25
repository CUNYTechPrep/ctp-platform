// Staff invitation database access. Every write runs in a transaction with its
// AuditLog row, so an invitation can never be created or revoked without a trail.
// Callers check the actor is STAFF (route handlers do this before calling here).

import { emailsWithAccount, type Db } from "../auth/store";
import { ACCOUNT_ROLES, ROLE_LABELS, canHaveAccount, type Role } from "../roles";
import { checkInvitationTarget } from "./policy";
import { invitationExpiry, normalizeEmailInput, normalizeGithubInput, type InvitationInput } from "./schema";
import { invitationStatus, statusWhere, type InvitationStatus } from "./status";

export const INVITATION_PAGE_SIZE = 25;

export type InvitationView = {
  id: string;
  email: string | null;
  githubLogin: string | null;
  role: Role;
  status: InvitationStatus;
  cohort: { name: string; slug: string } | null;
  organization: { name: string } | null;
  invitedBy: string;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
};

export type CreateInvitationResult =
  | { ok: true; invitation: InvitationView; warnings: string[] }
  | { ok: false; status: 400 | 404; message: string; errors?: string[] };

/** What is wrong with the chosen cohort or organization, or null. */
export async function placementProblem(db: Db, input: { cohortId: string | null; organizationId: string | null }): Promise<string | null> {
  const { cohortId, organizationId } = input;
  if (cohortId && !(await db.cohort.findUnique({ where: { id: cohortId }, select: { id: true } }))) return "Choose a cohort from the list.";
  if (organizationId && !(await db.organization.findUnique({ where: { id: organizationId }, select: { id: true } }))) {
    return "Choose an organization from the list.";
  }
  return null;
}

/**
 * Creates an invitation and its audit row. Blocking problems (a sign-in method
 * the role cannot use, an unknown cohort or organization) stop the create.
 * Soft problems come back as warnings and the invitation is still created.
 */
export async function createInvitation(
  db: Db,
  input: { actorId: string; values: InvitationInput; now: Date },
): Promise<CreateInvitationResult> {
  const { actorId, values, now } = input;
  const email = normalizeEmailInput(values.email);
  const githubLogin = normalizeGithubInput(values.githubLogin);
  const cohortId = values.cohortId === "" ? null : values.cohortId;
  const organizationId = values.organizationId === "" ? null : values.organizationId;

  const check = checkInvitationTarget({ role: values.role, email, githubLogin });
  if (check.errors.length > 0) {
    return { ok: false, status: 400, message: check.errors[0] ?? "This invitation cannot be created.", errors: check.errors };
  }

  const problem = await placementProblem(db, { cohortId, organizationId });
  if (problem) return { ok: false, status: 400, message: problem };

  const warnings = [...check.warnings];
  if (email) {
    const existing = await db.user.findUnique({ where: { email }, select: { role: true } });
    if (existing && canHaveAccount(existing.role)) {
      warnings.push(
        `An account with this email already has the role ${ROLE_LABELS[existing.role]}. This invitation will not change that role.`,
      );
    }
    const duplicate = await db.invitation.findFirst({
      where: { email, ...statusWhere("pending", now) },
      select: { id: true },
    });
    if (duplicate) warnings.push("A pending invitation already exists for this email address.");
  }
  if (githubLogin) {
    const duplicate = await db.invitation.findFirst({
      where: { githubLogin, ...statusWhere("pending", now) },
      select: { id: true },
    });
    if (duplicate) warnings.push("A pending invitation already exists for this GitHub login.");
  }

  const expiresAt = invitationExpiry(now, values.expiresInDays);
  const created = await db.$transaction(async (tx) => {
    const row = await tx.invitation.create({
      data: {
        email,
        githubLogin,
        role: values.role,
        cohortId,
        organizationId,
        invitedById: actorId,
        expiresAt,
      },
      include: { cohort: { select: { name: true, slug: true } }, organization: { select: { name: true } }, invitedBy: { select: { name: true } } },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: "invitation.created",
        targetType: "invitation",
        targetId: row.id,
        metadata: {
          role: row.role,
          email,
          githubLogin,
          cohortId,
          organizationId,
          expiresAt: expiresAt.toISOString(),
        },
      },
    });
    return row;
  });

  return {
    ok: true,
    warnings,
    invitation: toView(created, now),
  };
}

type InvitationRecord = {
  id: string;
  email: string | null;
  githubLogin: string | null;
  role: Role;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  cohort: { name: string; slug: string } | null;
  organization: { name: string } | null;
  invitedBy: { name: string };
};

function toView(row: InvitationRecord, now: Date): InvitationView {
  return {
    id: row.id,
    email: row.email,
    githubLogin: row.githubLogin,
    role: row.role,
    status: invitationStatus(row, now),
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
    await tx.auditLog.create({
      data: {
        actorId,
        action: "invitation.revoked",
        targetType: "invitation",
        targetId: invitationId,
        metadata: { role: invitation.role, email: invitation.email, githubLogin: invitation.githubLogin },
      },
    });
    return { ok: true as const };
  });
}

const INVITATION_SELECT = {
  id: true,
  email: true,
  githubLogin: true,
  role: true,
  expiresAt: true,
  acceptedAt: true,
  revokedAt: true,
  createdAt: true,
  cohort: { select: { name: true, slug: true } },
  organization: { select: { name: true } },
  invitedBy: { select: { name: true } },
} as const;

/** One page of invitations, newest first, optionally filtered to one status. */
export async function listInvitations(db: Db, input: { status?: InvitationStatus; now: Date; page?: number }) {
  const page = Math.max(1, input.page ?? 1);
  const where = input.status ? statusWhere(input.status, input.now) : {};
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
    db.cohort.findMany({ orderBy: [{ year: "desc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.organization.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return { cohorts, organizations };
}

export type EmailableInvitation = { id: string; email: string; role: Role; emailedAt: Date | null };

/**
 * Every open invitation with an email address, newest first, and when it was last
 * emailed. People who already have an account are left out: it would do nothing for them.
 */
export async function listEmailableInvitations(db: Db, now: Date): Promise<EmailableInvitation[]> {
  const rows = await db.invitation.findMany({
    where: { ...statusWhere("pending", now), email: { not: null }, role: { in: [...ACCOUNT_ROLES] } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, email: true, role: true },
  });
  const hasAccount = await emailsWithAccount(db, rows.flatMap(({ email }) => email ?? []));
  const sends = await db.auditLog.findMany({
    where: { action: "invitation.emailed", targetType: "invitation", targetId: { in: rows.map((row) => row.id) } },
    orderBy: { createdAt: "asc" },
    select: { targetId: true, createdAt: true },
  });
  // Oldest first, so the last send of each invitation is the one that stays.
  const emailedAt = new Map(sends.map((send) => [send.targetId, send.createdAt]));
  return rows.flatMap(({ id, email, role }) => (email && !hasAccount.has(email) ? [{ id, email, role, emailedAt: emailedAt.get(id) ?? null }] : []));
}
