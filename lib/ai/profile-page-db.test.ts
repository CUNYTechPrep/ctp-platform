// The whole profile page, against the local Postgres (DATABASE_URL): what the server gives
// it about the router's keys, for the fellow and for everyone else. Fixtures are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import { ROLES, type Role } from "../roles";
import type { CodeUse } from "./code-use";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the profile page tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const prisma = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const db = prisma as unknown as Db;
const ids = { ana: "", ben: "", cohort: "", profile: "" };
let reader: { id: string; roles: Role[] } | null = null;

vi.mock("@/lib/auth/session", () => ({
  withViewer: (run: (session: unknown, db: Db) => unknown) => run(reader && { user: { ...reader, githubLogin: null } }, db),
  viewerOf: (session: { user: { id: string; roles: Role[] } } | null) => session && { userId: session.user.id, roles: session.user.roles },
}));
vi.mock("./classroom-router-usage", () => ({
  getCodeUse: async (): Promise<CodeUse> => {
    const about = (id: string) => ({ id: `${RUN}-${id}`, name: `key-${RUN}-${id}` });
    const parts = [{ name: "image" as const, used: 0.5, limit: 3, unit: "usd" as const, period: "month" as const }];
    return { state: "ok", keys: [{ ...about("ana"), used: 4, limit: 8 }, { ...about("ben"), used: 1, limit: 8 }], models: [{ ...about("ana-models"), parts }, { ...about("ben-models"), parts }] };
  },
}));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("not found"); } }));
vi.mock("@/app/people/[id]/profile-view", () => ({ PublicProfileView: () => null, NO_NAME: "" }));

const { default: PersonPage } = await import("@/app/people/[id]/page");
/** Everything the page is made of, as text. */
const page = async (as: typeof reader) => {
  reader = as;
  return JSON.stringify(await PersonPage({ params: Promise.resolve({ id: ids.profile }) }));
};

beforeAll(async () => {
  for (const name of ["ana", "ben"] as const) ids[name] = (await db.user.create({ data: { name, email: `page-${name}-${RUN}@ctp-test.example`, role: "FELLOW" } })).id;
  ids.profile = (await db.profile.create({ data: { userId: ids.ana, visibility: "PUBLIC" } })).publicId;
  ids.cohort = (await db.cohort.create({ data: { name: RUN, slug: `page-${RUN}`, season: "SPRING", year: 2098 } })).id;
  await db.section.create({ data: { cohortId: ids.cohort, name: "Friday", slug: "friday", members: { create: [{ githubLogin: `ana-${RUN}`, role: "FELLOW", userId: ids.ana }] } } });
  await db.routerKey.createMany({ data: [{ routerId: `${RUN}-ana`, kind: "CODE", userId: ids.ana }, { routerId: `${RUN}-ana-models`, kind: "MODELS", userId: ids.ana }, { routerId: `${RUN}-ben`, kind: "CODE", userId: ids.ben }, { routerId: `${RUN}-ben-models`, kind: "MODELS", userId: ids.ben }] });
});
afterAll(async () => {
  await db.cohort.deleteMany({ where: { id: ids.cohort } });
  await db.user.deleteMany({ where: { id: { in: [ids.ana, ids.ben] } } });
  await prisma.$disconnect();
});

describe("a profile", () => {
  it("gives a fellow their own keys with the limits, and nothing about anyone else's", async () => {
    const own = await page({ id: ids.ana, roles: ["FELLOW"] });
    for (const mine of [`key-${RUN}-ana"`, `key-${RUN}-ana-models"`]) expect(own).toContain(mine);
    expect(own).not.toContain(`${RUN}-ben`);
    expect(own).not.toMatch(/token["_ ]*:|authorization|admin\/keys/i);
  });

  it("gives staff the keys of this fellow only", async () => {
    const seen = await page({ id: ids.ben, roles: ["STAFF"] });
    expect(seen).toContain(`key-${RUN}-ana-models"`);
    expect(seen).not.toContain(`${RUN}-ben`);
  });

  it.each([null, ...ROLES.filter((role) => role !== "STAFF")])("has no key for %s", async (role) => {
    expect(await page(role && { id: ids.ben, roles: [role] })).not.toContain(`key-${RUN}`);
  });
});
