// Invitation create and revoke against the local Postgres. Every create and revoke
// must leave an AuditLog row. Fixtures carry a per-run suffix and are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import { EVERY_STAFF_ACCESS } from "../permissions";
import { Role } from "../../generated/prisma-node/enums";
import { createAdapter } from "../db";
import type { FindGitHubAccount } from "../auth/github-account";
import type { Db } from "../auth/store";
import { createInvitation, listInvitations, revokeInvitation } from "./service";
import { invitationSchema, type InvitationInput } from "./schema";
import { twoSemesters } from "../dev-data/test-cohort";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the invitation integration tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "ctp-test.example";
const prisma = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const db = prisma as unknown as Db;
const now = new Date();

let staffId = "";
let cohortId = "";
let orgId = "";

/** GitHub, with a made-up account for every login. */
const findGitHub: FindGitHubAccount = async (login) => ({ ok: true, account: { id: `number-of-${login}`, login, name: "Ana Reyes" } });

const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;

function values(overrides: Partial<InvitationInput> = {}): InvitationInput {
  return invitationSchema.parse({
    email: "",
    githubLogin: "",
    role: "FELLOW",
    cohortId: "",
    organizationId: "",
    expiresInDays: 14,
    ...overrides,
  });
}

async function auditFor(invitationId: string) {
  return db.auditLog.findMany({ where: { targetType: "invitation", targetId: invitationId }, orderBy: { createdAt: "asc" } });
}

beforeAll(async () => {
  const staff = await db.user.create({ data: { name: `Invite Staff ${RUN}`, email: email("staff"), role: Role.STAFF, staffAccess: { create: EVERY_STAFF_ACCESS }, emailVerified: true } });
  staffId = staff.id;
  const cohort = await db.cohort.create({ data: { name: `Invite Cohort ${RUN}`, ...twoSemesters(`invite-cohort-${RUN}`) } });
  cohortId = cohort.id;
  const org = await db.organization.create({ data: { name: `Invite Org ${RUN}`, slug: `invite-org-${RUN}`, kind: "EMPLOYER" } });
  orgId = org.id;
});

afterAll(async () => {
  const users = await db.user.findMany({ where: { email: { endsWith: `-${RUN}@${DOMAIN}` } }, select: { id: true } });
  const userIds = users.map((u) => u.id);
  const invitations = await db.invitation.findMany({
    where: { OR: [{ invitedById: { in: userIds } }, { githubLogin: { contains: RUN } }, { email: { endsWith: `-${RUN}@${DOMAIN}` } }] },
    select: { id: true },
  });
  const invitationIds = invitations.map((i) => i.id);
  await db.auditLog.deleteMany({ where: { OR: [{ targetId: { in: invitationIds } }, { actorId: { in: userIds } }, { targetId: { in: [cohortId, orgId] } }] } });
  await db.invitation.deleteMany({ where: { id: { in: invitationIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await db.cohort.deleteMany({ where: { id: cohortId } });
  await db.organization.deleteMany({ where: { id: orgId } });
  await prisma.$disconnect();
});

describe("createInvitation", () => {
  it("creates an email invitation with an audit row, lowercased and expiring in 14 days", async () => {
    const result = await createInvitation(db, {
      actorId: staffId,
      now,
      findGitHub,
      values: values({ email: `  New.Person-${RUN}@${DOMAIN} `, role: "MENTOR" }),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const row = await db.invitation.findUniqueOrThrow({ where: { id: result.invitation.id } });
    expect(row.email).toBe(`new.person-${RUN}@${DOMAIN}`);
    expect(row.role).toBe("MENTOR");
    expect(row.invitedById).toBe(staffId);
    expect(row.expiresAt.getTime() - now.getTime()).toBe(14 * 24 * 60 * 60 * 1000);
    const audit = await auditFor(row.id);
    expect(audit.map((a) => a.action)).toEqual(["invitation.created"]);
    expect(audit[0]?.actorId).toBe(staffId);
    expect(audit[0]?.metadata).toMatchObject({ role: "MENTOR", email: `new.person-${RUN}@${DOMAIN}` });
  });

  it("creates a GitHub invitation with cohort and organization, and strips a leading @", async () => {
    const result = await createInvitation(db, {
      actorId: staffId,
      now,
      findGitHub,
      values: values({ githubLogin: `@Gh-Fellow-${RUN}`, role: "FELLOW", cohortId, organizationId: orgId, expiresInDays: 30 }),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const row = await db.invitation.findUniqueOrThrow({ where: { id: result.invitation.id } });
    expect(row).toMatchObject({ githubLogin: `gh-fellow-${RUN}`, githubId: `number-of-gh-fellow-${RUN}` });
    expect(result.gitHub?.name).toBe("Ana Reyes");
    expect(row.cohortId).toBe(cohortId);
    expect(row.organizationId).toBe(orgId);
    expect(result.invitation.cohort?.name).toBe(`Invite Cohort ${RUN}`);
  });

  it.each([
    ["missing", 422, /no person called/],
    ["unavailable", 503, /didn't answer/],
  ] as const)("creates nothing when the GitHub account is %s", async (reason, status, message) => {
    const githubLogin = `${reason}-${RUN}`;
    const result = await createInvitation(db, { actorId: staffId, now, findGitHub: async () => ({ ok: false, reason }), values: values({ githubLogin }) });
    expect(result).toMatchObject({ ok: false, status, field: "githubLogin", message: expect.stringMatching(message) });
    expect(await db.invitation.count({ where: { githubLogin } })).toBe(0);
  });

  it("finds the account of someone who changed their GitHub login", async () => {
    const user = await db.user.create({ data: { name: "Moved", email: email("moved"), role: Role.MENTOR, githubLogin: `before-${RUN}`, accounts: { create: { providerId: "github", accountId: `number-of-after-${RUN}` } } } });
    expect(await createInvitation(db, { actorId: staffId, now, findGitHub, values: values({ githubLogin: `after-${RUN}` }) })).toMatchObject({ ok: false, status: 409, account: { id: user.id } });
  });

  it("refuses an EPL partner invitation with only a GitHub login, and writes nothing", async () => {
    const before = await db.invitation.count({ where: { githubLogin: `partner-${RUN}` } });
    const result = await createInvitation(db, {
      actorId: staffId,
      now,
      findGitHub,
      values: values({ githubLogin: `partner-${RUN}`, role: "EPL_PARTNER" }),
    });
    expect(result).toMatchObject({ ok: false, status: 400 });
    expect(await db.invitation.count({ where: { githubLogin: `partner-${RUN}` } })).toBe(before);
  });

  it("refuses an unknown cohort without creating anything", async () => {
    const result = await createInvitation(db, {
      actorId: staffId,
      now,
      findGitHub,
      values: values({ email: email("nocohort"), cohortId: "does-not-exist" }),
    });
    expect(result).toMatchObject({ ok: false, status: 400 });
    expect(await db.invitation.count({ where: { email: email("nocohort") } })).toBe(0);
  });

  it("warns about an email-only invitation for a GitHub-only role", async () => {
    const result = await createInvitation(db, { actorId: staffId, now, findGitHub, values: values({ email: email("gh-only"), role: "STAFF" }) });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.warnings.join(" ")).toMatch(/verified GitHub email/);
  });
});

describe("revokeInvitation", () => {
  it("revokes a pending invitation and writes an audit row", async () => {
    const created = await createInvitation(db, { actorId: staffId, now, findGitHub, values: values({ email: email("revoke-me"), role: "ALUMNI" }) });
    if (!created.ok) throw new Error("fixture failed");
    const id = created.invitation.id;
    const result = await revokeInvitation(db, { actorId: staffId, invitationId: id, now });
    expect(result).toEqual({ ok: true });
    const row = await db.invitation.findUniqueOrThrow({ where: { id } });
    expect(row.revokedAt).not.toBeNull();
    const audit = await auditFor(id);
    expect(audit.map((a) => a.action)).toEqual(["invitation.created", "invitation.revoked"]);
    expect(audit[1]?.actorId).toBe(staffId);
  });

  it("refuses to revoke twice, with a 409 and no second audit row", async () => {
    const created = await createInvitation(db, { actorId: staffId, now, findGitHub, values: values({ email: email("twice"), role: "ALUMNI" }) });
    if (!created.ok) throw new Error("fixture failed");
    const id = created.invitation.id;
    await revokeInvitation(db, { actorId: staffId, invitationId: id, now });
    const again = await revokeInvitation(db, { actorId: staffId, invitationId: id, now });
    expect(again).toMatchObject({ ok: false, status: 409 });
    expect((await auditFor(id)).filter((a) => a.action === "invitation.revoked")).toHaveLength(1);
  });

  it("refuses to revoke an expired invitation", async () => {
    const expired = await db.invitation.create({
      data: { email: email("expired"), role: "ALUMNI", invitedById: staffId, expiresAt: new Date("2001-01-01T00:00:00Z") },
    });
    const result = await revokeInvitation(db, { actorId: staffId, invitationId: expired.id, now });
    expect(result).toMatchObject({ ok: false, status: 409 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/expired/);
  });

  it("returns 404 for an unknown invitation", async () => {
    const result = await revokeInvitation(db, { actorId: staffId, invitationId: "missing-invitation", now });
    expect(result).toMatchObject({ ok: false, status: 404 });
  });
});

describe("listInvitations", () => {
  it("filters by derived status and reports revoked rows as revoked", async () => {
    const created = await createInvitation(db, { actorId: staffId, now, findGitHub, values: values({ email: email("listed"), role: "ALUMNI" }) });
    if (!created.ok) throw new Error("fixture failed");
    await revokeInvitation(db, { actorId: staffId, invitationId: created.invitation.id, now });
    const revoked = await listInvitations(db, { status: "revoked", now, page: 1 });
    expect(revoked.rows.some((r) => r.id === created.invitation.id && r.status === "revoked")).toBe(true);
    const pending = await listInvitations(db, { status: "pending", now, page: 1 });
    expect(pending.rows.some((r) => r.id === created.invitation.id)).toBe(false);
  });
});
