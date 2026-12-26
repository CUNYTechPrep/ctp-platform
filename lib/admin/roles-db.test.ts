// Changing somebody's roles, against the local Postgres. Everything it makes has a
// per-run suffix and is removed at the end.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Role } from "../../generated/prisma-node/enums";
import { createAuth } from "../auth/create-auth";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { loadHomeworkViewer } from "../homework/access";
import { createInvitation } from "../invitations/service";
import { listDirectory } from "../profiles/service";
import { rolesOf } from "../roles";
import { listPeople } from "./people";
import { changeRoles } from "./roles";
import { EVERY_STAFF_ACCESS } from "../permissions";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required for this test (see .env)");
const prisma = new PrismaClient({ adapter: createAdapter(url) });
const db = prisma as unknown as Db;
const RUN = randomUUID().slice(0, 8);
const email = (name: string) => `roles-${name}-${RUN}@ctp-test.example`;
const ours = { email: { endsWith: `-${RUN}@ctp-test.example` } };
let staff = "";

const make = async (name: string, role: Role | null, extraRoles: Role[] = []) =>
  (await db.user.create({ data: { name: `${name} ${RUN}`, email: email(name), githubLogin: `roles-${name}-${RUN}`, role, extraRoles, emailVerified: true, profile: { create: {} }, ...(role === "STAFF" ? { staffAccess: { create: EVERY_STAFF_ACCESS } } : {}) } })).id;
const signIn = (userId: string) => db.session.create({ data: { userId, token: randomUUID(), expiresAt: new Date(Date.now() + 86_400_000) } });
const sessions = (userId: string) => db.session.count({ where: { userId } });
const now = async (id: string) => rolesOf(await db.user.findUniqueOrThrow({ where: { id } }));
const change = (userId: string, from: Role[], to: Role[], actorId = staff) => changeRoles(db, { actorId, userId, from, to, source: "admin" });

beforeAll(async () => {
  staff = await make("staff", "STAFF");
});

afterAll(async () => {
  const ids = (await db.user.findMany({ where: ours, select: { id: true } })).map(({ id }) => id);
  await db.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { targetId: { in: ids } }] } });
  await db.invitation.deleteMany({ where: ours });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

describe("changeRoles", () => {
  it("adds and takes away roles, and writes down both", async () => {
    const id = await make("alum", "ALUMNI");
    await signIn(id);
    expect(await change(id, ["ALUMNI"], ["MENTOR", "ALUMNI"])).toEqual({ ok: true });
    expect(await now(id)).toEqual(["ALUMNI", "MENTOR"]);
    // They can sign in the same ways, so they stay signed in.
    expect(await sessions(id)).toBe(1);
    expect(await change(id, ["ALUMNI", "MENTOR"], ["MENTOR"])).toEqual({ ok: true });
    expect(await now(id)).toEqual(["MENTOR"]);
    const audit = await db.auditLog.findMany({ where: { targetId: id }, orderBy: { createdAt: "asc" } });
    expect(audit).toMatchObject([
      { actorId: staff, action: "user.roles_changed", metadata: { from: ["ALUMNI"], to: ["MENTOR", "ALUMNI"], source: "admin" } },
      { actorId: staff, action: "user.roles_changed", metadata: { from: ["ALUMNI", "MENTOR"], to: ["MENTOR"], source: "admin" } },
    ]);
  });

  it("signs somebody out who becomes staff, because they may have come in by email link", async () => {
    const id = await make("promoted", "MENTOR");
    await signIn(id);
    expect(await change(id, ["MENTOR"], ["MENTOR", "STAFF"])).toEqual({ ok: true });
    expect(await now(id)).toEqual(["STAFF", "MENTOR"]);
    expect(await sessions(id)).toBe(0);
  });

  it("ends the old session of an account without a role that gets one", async () => {
    for (const to of ["STAFF", "MENTOR"] as const) {
      const id = await make(`no-role-${to.toLowerCase()}`, null);
      await signIn(id);
      expect(await change(id, [], [to])).toEqual({ ok: true });
      expect(await sessions(id)).toBe(0);
    }
  });

  it("refuses a pair that can't sign in, no roles at all, and a page that was out of date", async () => {
    const id = await make("partner", "EPL_PARTNER");
    expect(await change(id, ["EPL_PARTNER"], ["EPL_PARTNER", "STAFF"])).toMatchObject({ ok: false, status: 409 });
    expect(await change(id, ["EPL_PARTNER"], [])).toMatchObject({ ok: false, status: 409 });
    expect(await change(id, ["MENTOR"], ["ALUMNI"])).toMatchObject({ ok: false, status: 409 });
    expect(await change(id, ["EPL_PARTNER"], ["EPL_PARTNER"])).toMatchObject({ ok: false, status: 409 });
    expect(await now(id)).toEqual(["EPL_PARTNER"]);
  });

  it("doesn't let the database have such a pair either, or the same role twice", async () => {
    for (const [role, extraRoles] of [["EPL_PARTNER", ["STAFF"]], ["ALUMNI", ["FELLOW", "EPL_PARTNER"]], ["MENTOR", ["MENTOR"]], [null, ["STAFF"]]] as [Role | null, Role[]][]) {
      await expect(make("refused", role, extraRoles)).rejects.toThrow();
    }
  });

  it("keeps a suspended account suspended", async () => {
    const id = await make("suspended", "ALUMNI");
    await db.user.update({ where: { id }, data: { status: "SUSPENDED" } });
    expect(await change(id, ["ALUMNI"], ["ALUMNI", "MENTOR"])).toEqual({ ok: true });
    expect((await db.user.findUniqueOrThrow({ where: { id } })).status).toBe("SUSPENDED");
  });

  it("doesn't let staff take the role from themselves, or two of them from each other at once", async () => {
    expect(await change(staff, ["STAFF"], ["MENTOR"])).toMatchObject({ ok: false, status: 409 });
    expect(await change(staff, ["STAFF"], ["STAFF", "MENTOR"])).toEqual({ ok: true });
    const [a, b] = [await make("staff-a", "STAFF"), await make("staff-b", "STAFF")];
    const results = await Promise.all([change(b, ["STAFF"], ["MENTOR"], a), change(a, ["STAFF"], ["MENTOR"], b)]);
    expect(results.filter(({ ok }) => ok)).toHaveLength(1);
    expect(results.find(({ ok }) => !ok)).toMatchObject({ status: 403 });
    expect([...(await now(a)), ...(await now(b))].filter((role) => role === "STAFF")).toHaveLength(1);
  });

  it("refuses anyone who isn't staff, suspended staff too", async () => {
    const [mentor, gone, target] = [await make("a-mentor", "MENTOR"), await make("gone", "STAFF"), await make("target", "ALUMNI")];
    await db.user.update({ where: { id: gone }, data: { status: "SUSPENDED" } });
    for (const actor of [mentor, gone]) expect(await change(target, ["ALUMNI"], ["STAFF"], actor)).toMatchObject({ ok: false, status: 403 });
    expect(await change(mentor, ["MENTOR"], ["MENTOR", "STAFF"], mentor)).toMatchObject({ ok: false, status: 403 });
    expect(await now(target)).toEqual(["ALUMNI"]);
  });
});

describe("what somebody with two roles gets", () => {
  it("is found under both roles, and has every role in their session", async () => {
    const id = await make("both", "ALUMNI", ["MENTOR"]);
    for (const role of ["ALUMNI", "MENTOR"] as const) {
      const { rows } = await listDirectory(db, { userId: staff, roles: ["STAFF"] }, { role, q: `both ${RUN}` });
      expect(rows.map(({ user }) => user.roles)).toEqual([["ALUMNI", "MENTOR"]]);
    }
    expect((await listPeople(db, { q: email("both") })).rows).toMatchObject([{ id, roles: ["ALUMNI", "MENTOR"] }]);

    const { token } = await signIn(id);
    const auth = createAuth({ db, config: { secret: "test-secret-for-roles-0123456789-abcdef-xyz", baseURL: "http://localhost:8787", github: null, bootstrapStaffLogins: [], mailer: { kind: "none" }, devOutbox: false }, kv: null });
    const found = await (await auth.$context).internalAdapter.findSession(token);
    expect(found?.user).toMatchObject({ role: "ALUMNI", extraRoles: ["MENTOR"] });
  });

  it("opens their own homework when one of the roles does", async () => {
    const id = await make("alum-and-fellow", "FELLOW", ["ALUMNI"]);
    expect((await loadHomeworkViewer(db, { id, githubLogin: null })).onlyReviews).toBe(false);
    expect((await loadHomeworkViewer(db, { id: await make("just-alum", "ALUMNI", ["MENTOR"]), githubLogin: null })).onlyReviews).toBe(true);
  });
});

describe("an invitation for someone who has an account", () => {
  const invite = (values: { email?: string; githubLogin?: string }) => createInvitation(db, { actorId: staff, now: new Date(), findGitHub: async (name) => ({ ok: true, account: { id: `made-up-${name}`, login: name, name: null } }), values: { email: "", githubLogin: "", role: "MENTOR", cohortId: "", organizationId: "", expiresInDays: 14, ...values } });

  it("isn't made. The answer names the account, found by email or by GitHub login", async () => {
    const id = await make("known", "ALUMNI");
    for (const target of [{ email: email("known") }, { githubLogin: `roles-known-${RUN}` }]) {
      expect(await invite(target)).toMatchObject({ ok: false, status: 409, account: { id, email: email("known"), roles: ["ALUMNI"], suspended: false } });
    }
    expect(await db.invitation.count({ where: ours })).toBe(0);
  });

  it("is refused when the two belong to different accounts", async () => {
    await make("one", "ALUMNI");
    await make("two", "ALUMNI");
    const result = await invite({ email: email("one"), githubLogin: `roles-two-${RUN}` });
    expect(result).toMatchObject({ ok: false, status: 409 });
    expect(result).not.toHaveProperty("account");
  });
});
