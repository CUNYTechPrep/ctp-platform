// Signs in as each kind of person, and opens every entry of their menu, against the local Postgres (DATABASE_URL). A page that sends
// them away, says they may not, or isn't there makes this fail. The pages and their checks are the real ones. Only the cookie isn't.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { Db } from "../auth/store";
import { createNodeClient } from "../db-node";
import { inSemester, teaches, twoSemesters, withTracks } from "../dev-data/test-cohort";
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
  "a fellow whose team plans somewhere else": { role: "FELLOW", section: "web", as: "FELLOW" },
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
let [owls, elsewhere] = ["", ""];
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
  const team = (name: string, people: string[], plansHere = true) => db.team.create({ data: { ...inSemester(cohortId), name: `${name} ${RUN}`, track: "WEB_DEV", sectionId: sections.web, plansHere, members: { create: people.map((person) => ({ userId: ids[person]! })) } } });
  // Only someone who's enrolled in the cohort has a team.
  for (const name of ["a fellow", "a fellow whose team plans somewhere else"]) await db.cohortMembership.create({ data: { userId: ids[name]!, cohortId, role: "FELLOW", ...withTracks(cohortId, { SPRING: "WEB_DEV" }) } });
  ({ id: owls } = await team("Owls", ["a fellow"]));
  ({ id: elsewhere } = await team("Apart", ["a fellow whose team plans somewhere else", "a fellow"], false));
});
afterAll(async () => {
  await db.cohort.deleteMany({ where: { id: cohortId } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await db.$disconnect();
});

const open = async (url: string, search: Record<string, string> = {}, params: object = {}) => {
  // The class docs share one page.tsx, and the entry opens the first one.
  const [, page] = /^\/class-docs\/(.+)$/.exec(url) ?? [];
  const { default: Page } = (await import(/* @vite-ignore */ new URL(`../../app${page ? "/class-docs/[page]" : url}/page.tsx`, import.meta.url).pathname)) as { default: (props: object) => Promise<unknown> };
  return Page({ searchParams: Promise.resolve(search), params: Promise.resolve({ page, ...params }) }).then((page) => ((page as { type?: { name?: string } } | null)?.type?.name === "DirectoryClosed" ? "closed for them" : "open"), (error: Error) => error.message);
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
    expect(answers).toEqual(Object.fromEntries(urls.map((url) => [url, "open"])));
  }, 60_000);
});

describe("Sprint", () => {
  const PAGES = ["/me/sprint", "/me/sprint/planning", "/me/sprint/planning/roles", "/me/sprint/planning/start", "/me/sprint/standup"];

  it("is only for teams that plan here", async () => {
    reader = ids["a fellow whose team plans somewhere else"]!;
    expect((await siteMenu()).main.map(({ title }) => title)).toContain("Your team");
    // Sprint opens on the other teams then.
    expect((await siteMenu()).main.find(({ title }) => title === "Sprint")?.url).toBe("/me/sprint/teams");
    for (const url of PAGES) expect([url, await open(url)]).toEqual([url, "to /me/team"]);
    expect(await open("/me/team")).toBe("open");
  }, 60_000);

  it("has every team's sprint for someone on a team, and for a TA and an instructor, and for nobody else", async () => {
    for (const [name, answer] of [["a fellow", "open"], ["a fellow whose team plans somewhere else", "open"], ["an instructor", "open"], ["a fellow without a section", "to /me"], ["a TA", "open"], ["a data science TA", "to /me"], ["a data science instructor", "to /me"], ["web dev staff", "to /me"], ["a partner", "to /me"], ["a mentor", "to /me"]] as const) {
      reader = ids[name]!;
      expect([name, await open("/me/sprint/teams", { team: owls })]).toEqual([name, answer]);
    }
  }, 60_000);

  it("opens the team that plans here for someone on two, and leads to the other one's own page", async () => {
    reader = ids["a fellow"]!;
    for (const url of PAGES) {
      expect([url, await open(url), await open(url, { team: owls })]).toEqual([url, "open", "open"]);
      expect([url, await open(url, { team: elsewhere })]).toEqual([url, `to /me/team?team=${elsewhere}`]);
    }
    // Without the app's key it goes back to Planning, of the team that plans here, and not of the first one from A to Z.
    expect(await open("/me/sprint/planning/new")).toBe(`to /me/sprint/planning?team=${owls}`);
  }, 60_000);

  it("is where the old addresses lead, with the team, the sprint and the week", async () => {
    const old = (path: string, search: Record<string, string> = {}) => open("/me/team/[...old]", search, { old: path.split("/") });
    expect(await old("planning/work", { team: owls, sprint: "2" })).toBe(`to /me/sprint/planning?sprint=2&team=${owls}`);
    expect(await old("brainstorm", { next: "https://elsewhere.example" })).toBe("to /me/sprint/planning");
    expect(await old("plan", { week: "3" })).toBe("to /me/sprint/standup?week=3");
    expect(await old("backlog", { show: "all" })).toBe("to /me/sprint/planning/all-teams");
    expect(await old("timeline", { show: "all" })).toBe("to /me/team/others?show=all");
    expect(await old("people")).toBe("to /me/team");
    expect([await old("nothing"), await old("constructor")]).toEqual(["not found", "not found"]);
    expect(await open("/me/team", { sprint: "2", team: owls })).toBe(`to /me/sprint?sprint=2&team=${owls}`);
  });
});
