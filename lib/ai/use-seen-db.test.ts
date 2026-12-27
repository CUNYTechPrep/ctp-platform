// What the token pages give the staff of one track, against the local Postgres (DATABASE_URL).
// There's a fellow in each track, one in none, and keys of staff and of nobody. It looks at all
// that the server gives each page. Fixtures are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../generated/prisma-node/client";
import { listPeople } from "../admin/people";
import type { Db } from "../auth/store";
import { createAdapter } from "../db";
import type { Permission, StaffRole, TrackName, Who } from "../permissions";
import type { Role } from "../roles";
import type { CodeUse } from "./code-use";
import { hasHelpUse, loadHelpUse } from "./help-use";
import type { RouterDays, RouterUsage } from "./router-usage";
import { inSemester, twoSemesters, withTracks } from "../dev-data/test-cohort";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the token page tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const prisma = new PrismaClient({ adapter: createAdapter(DATABASE_URL) });
const db = prisma as unknown as Db;
/** Mo is in both tracks, and No in none. `colleague` is on staff. The last key is nobody's. */
const PEOPLE: Record<string, { role: Role; tracks: (TrackName | null)[] }> = {
  wendy: { role: "FELLOW", tracks: ["WEB_DEV"] },
  dan: { role: "FELLOW", tracks: ["DATA_SCIENCE"] },
  mo: { role: "FELLOW", tracks: ["WEB_DEV", "DATA_SCIENCE"] },
  no: { role: "FELLOW", tracks: [null] },
  colleague: { role: "STAFF", tracks: [] },
};
const FELLOWS = ["wendy", "dan", "mo", "no"];
const HOLDERS = [...Object.keys(PEOPLE), "nobody"];
const ids: Record<string, string> = {};
const cohorts: string[] = [];
let item = "";

const keyOf = (name: string) => `${RUN}-${name}`;
const parts = [{ name: "image" as const, used: 2.9, limit: 3, unit: "usd" as const, period: "month" as const }];
const used = { requests: 1, tokensIn: 100, tokensOut: 10, tokensCached: null, tokensStored: null, cachedOf: 0, people: 1 };
const use: CodeUse = { state: "ok", keys: HOLDERS.map((name) => ({ id: keyOf(name), name: `code-${keyOf(name)}`, used: 9, limit: 10 })), models: HOLDERS.map((name) => ({ id: `${keyOf(name)}-models`, name: `models-${keyOf(name)}`, parts })) };
const usage: RouterUsage = { state: "ok", more: false, rows: HOLDERS.map((name) => ({ keyId: keyOf(name), keyName: `code-${keyOf(name)}`, model: "code", used })) };
const days: RouterDays = { state: "ok", rows: [{ day: "2027-03-01", model: "code", used }] };

let reader: { id: string } & Who = { id: "", roles: [], staffRoles: [], extraPermissions: [] };
vi.mock("@/lib/auth/session", () => ({ requirePermission: async () => ({ user: reader }), withViewer: async (run: (session: unknown, db: Db) => unknown) => run({ user: reader }, db) }));
vi.mock("@/lib/ai/classroom-router-usage", () => ({ getCodeUse: async () => use }));
vi.mock("@/lib/ai/router-usage", () => ({ readRouterUsage: async () => usage, readRouterDays: async () => days }));
vi.mock("@/lib/ai/router-backends", () => ({ getBackends: async () => ({ state: "off" }) }));
vi.mock("@/lib/ai/router-limits", () => ({ readRouterLimits: async () => ({ state: "off" }) }));
vi.mock("@/lib/env", async (original) => ({ ...(await original<object>()), readRuntimeEnv: async () => ({}) }));
vi.mock("next/link", () => ({ default: ({ children }: { children: unknown }) => children }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }), redirect: (to: string) => { throw new Error(`to ${to}`); } }));

const searchParams = Promise.resolve({});
const { default: OverviewPage } = await import("@/app/admin/tokens/page");
const { default: KeysPage } = await import("@/app/admin/tokens/keys/page");
const { default: UsagePage } = await import("@/app/admin/tokens/usage/page");
const { default: HomeworkPage } = await import("@/app/admin/tokens/homework/page");

const be = (staffRoles: StaffRole[], extraPermissions: Permission[] = []) => (reader = { id: ids.colleague!, roles: ["STAFF"], staffRoles, extraPermissions });
const named = (text: string) => HOLDERS.filter((name) => text.includes(keyOf(name)) || text.includes(`${name} ${RUN}`));
/** Keys and Usage hand what they have on as it is, also to the browser. The other two add it up on the server first. */
const PAGES = {
  overview: async () => renderToStaticMarkup((await OverviewPage({ searchParams })) as ReactElement),
  keys: async () => JSON.stringify(await KeysPage()),
  usage: async () => JSON.stringify(await UsagePage({ searchParams })),
  homework: async () => JSON.stringify(await HomeworkPage({ searchParams })),
};

beforeAll(async () => {
  for (const [name, { role, tracks }] of Object.entries(PEOPLE)) {
    ids[name] = (await db.user.create({ data: { name: `${name} ${RUN}`, email: `seen-${name}-${RUN}@ctp-test.example`, role } })).id;
    await db.routerKey.createMany({ data: [{ routerId: keyOf(name), kind: "CODE", userId: ids[name] }, { routerId: `${keyOf(name)}-models`, kind: "MODELS", userId: ids[name] }] });
    for (const [index, track] of tracks.entries()) {
      const slug = `seen-${index}-${RUN}`;
      const cohort = await db.cohort.upsert({ where: { slug }, update: {}, create: { name: slug, ...twoSemesters(slug) } });
      if (!cohorts.includes(cohort.id)) cohorts.push(cohort.id);
      await db.cohortMembership.create({ data: { userId: ids[name], cohortId: cohort.id, role: "FELLOW", ...withTracks(cohort.id, { SPRING: track }) } });
    }
  }
  await db.section.create({ data: { ...inSemester(cohorts[0]!), name: "Friday", slug: "friday", members: { create: FELLOWS.map((name) => ({ githubLogin: `${name}-${RUN}`, role: "FELLOW" as const, userId: ids[name]! })) } } });
  item = (await db.homeworkItem.create({ data: { ...inSemester(cohorts[0]!), slug: `seen-${RUN}`, week: 1, position: 1, kind: "CODE", sheetHeading: "Seen", versions: { create: { number: 1, title: "A small problem", prompt: "", contentHash: RUN, publishedAt: new Date() } } } })).id;
  // A lot, so they're among the ten who used the most whatever else is in the database.
  await db.logRead.createMany({ data: FELLOWS.map((name) => ({ itemId: item, userId: ids[name]!, tokensIn: 900_000_000, tokensOut: 1 })) });
  await db.voiceUse.createMany({ data: FELLOWS.flatMap((name) => Array.from({ length: 200 }, () => ({ itemId: item, userId: ids[name]!, kind: "REPLY" as const, characters: 1 }))) });
});
afterAll(async () => {
  await db.homeworkItem.deleteMany({ where: { id: item } });
  await db.cohort.deleteMany({ where: { id: { in: cohorts } } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await prisma.$disconnect();
});

describe.each([
  ["web dev staff", ["WEB_DEV"], [], ["wendy", "no"]],
  ["data science staff", ["DATA_SCIENCE"], [], ["dan", "no"]],
  ["staff of both tracks", ["WEB_DEV", "DATA_SCIENCE"], [], FELLOWS],
  ["web dev staff who also handle the keys of staff", ["WEB_DEV"], ["keys.staff"], ["wendy", "no", "colleague", "nobody"]],
  ["an Admin", ["ADMIN"], [], HOLDERS],
  ["program staff who may open these pages", ["PROGRAM"], ["tokens.view", "help.view"], []],
] as [string, StaffRole[], Permission[], string[]][])("%s", (_name, staffRoles, extraPermissions, sees) => {
  it.each(["overview", "keys", "usage"] as const)("get the keys they look after on the page: %s", async (page) => {
    be(staffRoles, extraPermissions);
    expect(named(await PAGES[page]())).toEqual(sees);
  });

  it("get the names of the fellows they look after in the homework numbers, and everyone's total", async () => {
    be(staffRoles, extraPermissions);
    const page = await PAGES.homework();
    expect(named(page)).toEqual(sees.filter((name) => FELLOWS.includes(name)));
    expect(Number(/"all":\{"requests":\d+,"tokensIn":(\d+)/.exec(page)![1])).toBeGreaterThanOrEqual(4 * 900_000_000);
  });

  it("get the AI help of the same fellows, and a link to it", async () => {
    be(staffRoles, extraPermissions);
    const { rows } = await listPeople(db, { q: RUN, who: reader });
    for (const name of FELLOWS) {
      const help = await loadHelpUse(db, reader, ids[name]!, new Date(), async () => use);
      expect([name, help !== null, await hasHelpUse(db, reader, ids[name]!, new Date()), rows.find(({ id }) => id === ids[name])!.privatePage]).toEqual([name, sees.includes(name), sees.includes(name), sees.includes(name) ? "AI help" : null]);
    }
  });
});

it("shows only their keys inside a model too, and gives a filter the address of the line", async () => {
  be(["WEB_DEV"]);
  const open = async (params: Record<string, string>) => JSON.stringify(await UsagePage({ searchParams: Promise.resolve(params) }));
  expect(named(await open({ days: "30", by: "key", model: "code" }))).toEqual(["wendy", "no"]);
  // What the boxes send.
  await expect(open({ days: "30", by: "model", sort: "tokens", order: "desc", model: "code", person: "", key: "" })).rejects.toThrow("to /admin/tokens/usage?days=30&by=key&model=code");
});

it("adds up every key on the first page, also for the staff of one track", async () => {
  be(["WEB_DEV"]);
  expect(await PAGES.overview()).toContain("$54.00");
});
