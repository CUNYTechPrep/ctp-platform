// Someone who's invited and hasn't signed in has no account to find. The People page shows their invitation next to a search, only to whoever
// may invite people. Against the local Postgres (DATABASE_URL), with the real page.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { Db } from "../auth/store";
import { createNodeClient } from "../db-node";
import type { StaffRole, Who } from "../permissions";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the People page tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const db = createNodeClient(DATABASE_URL);
let reader: { id: string; githubLogin: null; ownsBackend: boolean } & Who;
let id = "";

vi.mock("@/lib/auth/session", () => ({ requirePermission: async () => ({ user: reader }), withViewer: async (run: (session: unknown, db: Db) => unknown) => run({ user: reader }, db) }));
vi.mock("@/lib/ai/classroom-router-usage", () => ({ getCodeUse: async () => ({ state: "off" }) }));
vi.mock("@/lib/ai/router-backends", () => ({ getBackends: async () => ({ state: "off" }) }));
vi.mock("next/link", () => ({ default: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), redirect: (to: string) => { throw new Error(`to ${to}`); } }));

const { default: PeoplePage } = await import("@/app/admin/people/page");

beforeAll(async () => {
  id = (await db.user.create({ data: { name: "Colleague", email: `people-${RUN}@ctp-test.example`, role: "STAFF", staffAccess: { create: { staffRoles: ["ADMIN"] } } } })).id;
  const invite = { invitedById: id, expiresAt: new Date(Date.now() + 86_400_000) };
  await db.invitation.createMany({ data: [
    { ...invite, email: `ada-${RUN}@ctp-test.example`, role: "MENTOR" },
    { ...invite, githubLogin: `ben-${RUN}`, role: "FELLOW" },
    { ...invite, email: `gone-${RUN}@ctp-test.example`, role: "MENTOR", revokedAt: new Date() },
  ] });
});
afterAll(async () => {
  await db.invitation.deleteMany({ where: { invitedById: id } });
  await db.user.delete({ where: { id } });
  await db.$disconnect();
});

/** What the page has of the invitations, for someone with these staff roles. */
const invited = async (staffRoles: StaffRole[], params: Record<string, string>) => {
  reader = { id, githubLogin: null, ownsBackend: false, roles: ["STAFF"], staffRoles, extraPermissions: [] };
  const page = (await PeoplePage({ searchParams: Promise.resolve(params) })) as { props: { invited: { rows: { email: string | null; githubLogin: string | null }[] } | null } };
  return page.props.invited?.rows.map(({ email, githubLogin }) => (email ?? githubLogin!).split(`-${RUN}`)[0]).sort() ?? null;
};

describe("a search on the People page", () => {
  it("finds open invitations by email and by GitHub login, for whoever may invite people", async () => {
    for (const role of ["ADMIN", "PROGRAM", "COHORT_MANAGER"] as const) expect(await invited([role], { q: RUN.toUpperCase() })).toEqual(["ada", "ben"]);
    expect(await invited(["ADMIN"], { q: `ben-${RUN}` })).toEqual(["ben"]);
  });

  it("says nothing about them to anyone else on staff", async () => {
    for (const roles of [[], ["WEB_DEV"], ["DATA_SCIENCE"]] as StaffRole[][]) expect(await invited(roles, { q: RUN })).toBeNull();
  });

  it("leaves them out of closed accounts and of a filter that's about accounts", async () => {
    expect(await invited(["ADMIN"], { q: RUN, show: "closed" })).toBeNull();
    expect(await invited(["ADMIN"], { q: RUN, role: "MENTOR" })).toBeNull();
  });
});
