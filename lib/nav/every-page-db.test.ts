// Signs in as each kind of person, and opens every entry of their menu, against the local Postgres (DATABASE_URL). A page that sends
// them away, says they may not, or isn't there makes this fail. The pages and their checks are the real ones. Only the cookie isn't.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { Db } from "../auth/store";
import { createNodeClient } from "../db-node";
import { inSemester, teaches, twoSemesters } from "../dev-data/test-cohort";
import type { StaffRole, TrackName } from "../permissions";
import type { Role } from "../roles";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the menu tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const db = createNodeClient(DATABASE_URL);
let reader: string | null = null;

vi.mock("next/headers", () => ({ headers: async () => new Headers({ cookie: "better-auth.session_token=made-up" }), cookies: async () => ({ get: () => undefined }) }));
const ended = (how: string) => () => {
  throw new Error(how);
};
vi.mock("next/navigation", () => ({ notFound: ended("not found"), forbidden: ended("forbidden"), redirect: (to: string) => ended(`to ${to}`)(), useRouter: () => ({}), usePathname: () => null, useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: () => null }));
vi.mock("@/lib/auth/runtime", () => ({
  withAuth: async (run: (auth: unknown, db: Db, runtime: unknown) => unknown) => {
    const user = reader && (await db.user.findUniqueOrThrow({ where: { id: reader } }));
    const session = user && { id: `session-${reader}`, needsCode: false, createdAt: new Date(), updatedAt: new Date(), expiresAt: new Date(Date.now() + 3_600_000) };
    return run({ api: { getSession: async () => user && { user, session } }, options: { session: { disableSessionRefresh: true } } }, db, { config: {}, kv: null });
  },
}));

const { siteMenu } = await import("./site-menu");
const { aiPagesFor } = await import("./ai-pages");
const { getSession } = await import("../auth/session");

type Someone = { role: Role; teach?: ["TA" | "INSTRUCTOR", TrackName]; staff?: StaffRole[]; section?: "web" | "data"; as?: "FELLOW" | "TA" | "INSTRUCTOR"; badge?: boolean };
const PEOPLE: Record<string, Someone> = {
  "a fellow": { role: "FELLOW", section: "web", as: "FELLOW" },
  "a data science fellow": { role: "FELLOW", section: "data", as: "FELLOW" },
  "a fellow without a section": { role: "FELLOW" },
  "a TA": { role: "MENTOR", teach: ["TA", "WEB_DEV"], section: "web", as: "TA" },
  "an instructor": { role: "MENTOR", teach: ["INSTRUCTOR", "WEB_DEV"], section: "web", as: "INSTRUCTOR" },
  "a data science TA": { role: "MENTOR", teach: ["TA", "DATA_SCIENCE"], section: "data", as: "TA" },
  "a data science instructor": { role: "MENTOR", teach: ["INSTRUCTOR", "DATA_SCIENCE"], section: "data", as: "INSTRUCTOR" },
  "a TA without a section": { role: "MENTOR", teach: ["TA", "WEB_DEV"] },
  "web dev staff": { role: "STAFF", staff: ["WEB_DEV"] },
  "data science staff": { role: "STAFF", staff: ["DATA_SCIENCE"] },
  "an admin": { role: "STAFF", staff: ["ADMIN"] },
  "a cohort manager": { role: "STAFF", staff: ["COHORT_MANAGER"] },
  "program staff": { role: "STAFF", staff: ["PROGRAM"] },
  "staff without a staff role": { role: "STAFF" },
  "an admin who teaches": { role: "STAFF", staff: ["ADMIN"], teach: ["INSTRUCTOR", "WEB_DEV"], section: "web", as: "INSTRUCTOR" },
  "a partner": { role: "EPL_PARTNER" },
  "a mentor": { role: "MENTOR" },
  "an alum": { role: "ALUMNI" },
  "an alum with a badge": { role: "ALUMNI", badge: true },
};
const ids: Record<string, string> = {};
let cohortId = "";

beforeAll(async () => {
  cohortId = (await db.cohort.create({ data: { name: RUN, ...twoSemesters(`menu-${RUN}`) } })).id;
  const sections = {
    web: (await db.section.create({ data: { ...inSemester(cohortId), name: "Friday", slug: "friday" } })).id,
    data: (await db.section.create({ data: { ...inSemester(cohortId), name: "Data", slug: "data", track: "DATA_SCIENCE" } })).id,
  };
  let count = 0;
  for (const [name, { role, teach, staff, section, as, badge }] of Object.entries(PEOPLE)) {
    const login = `menu-${count++}-${RUN}`;
    const user = await db.user.create({ data: { name, email: `${login}@ctp-test.example`, role, ...(teach ? teaches(...teach) : {}), ...(staff ? { staffAccess: { create: { staffRoles: staff } } } : {}) } });
    ids[name] = user.id;
    if (section && as) await db.sectionMember.create({ data: { sectionId: sections[section], githubLogin: login, role: as, userId: user.id } });
    if (badge) await db.badge.create({ data: { userId: user.id, kind: "TPM", shown: true } });
  }
  await db.team.create({ data: { ...inSemester(cohortId), name: `Owls ${RUN}`, track: "WEB_DEV", sectionId: sections.web, members: { create: { userId: ids["a fellow"]! } } } });
});
afterAll(async () => {
  await db.cohort.deleteMany({ where: { id: cohortId } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await db.$disconnect();
});

const open = async (url: string) => {
  const { default: Page } = (await import(/* @vite-ignore */ new URL(`../../app${url}/page.tsx`, import.meta.url).pathname)) as { default: (props: object) => Promise<unknown> };
  return Page({ searchParams: Promise.resolve({}), params: Promise.resolve({}) }).then((page) => ((page as { type?: { name?: string } } | null)?.type?.name === "DirectoryClosed" ? "closed for them" : "open"), (error: Error) => error.message);
};

describe("every entry of the menu opens", () => {
  it.each(Object.keys(PEOPLE))("for %s", async (name) => {
    reader = ids[name]!;
    const { main, more, teams } = await siteMenu();
    const urls = [...new Set([...main, ...more, ...teams, ...aiPagesFor((await getSession())!.user)].map(({ url }) => url))];
    expect(urls.length).toBeGreaterThan(0);
    const answers: Record<string, string> = {};
    for (const url of urls) answers[url] = await open(url);
    // Cohorts opens on the one that's running, when it's only one.
    if (answers["/admin/cohorts"]?.startsWith("to /admin/cohorts/")) answers["/admin/cohorts"] = "open";
    // Your advancement is a few pages, and opens on the first one that they have.
    const first = answers["/me/advancement"]?.match(/^to (\/me\/advancement\/\w+)$/)?.[1];
    if (first) answers["/me/advancement"] = await open(first);
    expect(answers).toEqual(Object.fromEntries(urls.map((url) => [url, "open"])));
  }, 60_000);
});
