// The three pages about a person, against the local Postgres (DATABASE_URL): the profile that
// others see, the dashboard of whoever is signed in, and a fellow's private page. It looks
// at all that the server gives each page. Fixtures are removed in afterAll.

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createNodeClient } from "../db-node";
import type { CodeUse } from "../ai/code-use";
import type { Db } from "../auth/store";
import type { AdvancementPath } from "../dashboard/advancement-pages";
import type { ProfileVisibility } from "../profiles/visibility";
import { ROLES, type Role } from "../roles";
import { EVERY_STAFF_ACCESS, type Who } from "../permissions";
import { inSemester, twoSemesters, withTracks } from "../dev-data/test-cohort";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error("DATABASE_URL is required for the profile page tests (see .env)");

const RUN = randomUUID().slice(0, 8);
const prisma = createNodeClient(DATABASE_URL);
const db = prisma;
/** Ana is the fellow. Ben is another one, in the other section. `dataTa` is a TA of data science. */
const PEOPLE = { ana: ["FELLOW"], ben: ["FELLOW"], ta: ["ALUMNI", "TA"], otherTa: ["MENTOR", "TA"], instructor: ["INSTRUCTOR"], staff: ["STAFF"], staffInstructor: ["STAFF", "INSTRUCTOR"], dataTa: ["MENTOR", "TA"], partner: ["EPL_PARTNER"], noRole: [] } as const satisfies Record<string, readonly Role[]>;
type Person = keyof typeof PEOPLE;
const ids = {} as Record<Person, string>;
const addresses = {} as Record<Person, string>;
let cohortId = "";
let profileId = "";
let reader: ({ id: string } & Who) | null = null;
let routerAsked = 0;

const session = async () => {
  if (!reader) return null;
  const profile = await db.profile.findUniqueOrThrow({ where: { userId: reader.id } });
  return { user: { ...reader, name: "", email: "reader@ctp-test.example", image: null, githubLogin: null }, profile };
};
const signedIn = async () => {
  const found = await session();
  if (!found) throw new Error("to sign-in");
  return found;
};
vi.mock("@/lib/auth/session", () => ({
  getSession: () => session(),
  withViewer: async (run: (session: unknown, db: Db) => unknown) => run(await session(), db),
  requireUser: signedIn,
  requireRole: signedIn,
  viewerOf: ({ user }: { user: { id: string; roles: Role[] } }) => ({ userId: user.id, roles: user.roles }),
}));
vi.mock("@/lib/ai/classroom-router-usage", () => ({
  getCodeUse: async (): Promise<CodeUse> => {
    routerAsked += 1;
    const about = (id: string) => ({ id: `${RUN}-${id}`, name: `key-${RUN}-${id}` });
    const parts = [{ name: "image" as const, used: 0.5, limit: 3, unit: "usd" as const, period: "month" as const }];
    return { state: "ok", keys: [{ ...about("ana"), used: 4, limit: 8 }, { ...about("ben"), used: 1, limit: 8 }], models: [{ ...about("ana-models"), parts }, { ...about("ben-models"), parts }] };
  },
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
}));
vi.mock("@/app/people/[id]/profile-view", () => ({ PublicProfileView: () => null }));
vi.mock("@/app/fellows/[id]/fellow-view", () => ({ FellowView: () => null }));
vi.mock("@/app/fellows/[id]/parts-view", () => ({ PartsView: () => null }));
vi.mock("next/link", () => ({ default: () => null }));

const { default: ProfilePage } = await import("@/app/people/[id]/page");
const { default: FellowPage } = await import("@/app/fellows/[id]/page");
const DASHBOARD_PAGES = {
  overview: (await import("@/app/me/page")).default,
  homework: (await import("@/app/me/homework/page")).default,
  ai: (await import("@/app/me/ai/page")).default,
};
const ADVANCEMENT_PAGES = {
  "/me/advancement": (await import("@/app/me/advancement/page")).default,
  "/me/advancement/evidence": (await import("@/app/me/advancement/evidence/page")).default,
  "/me/advancement/weeks": (await import("@/app/me/advancement/weeks/page")).default,
  "/me/advancement/badges": (await import("@/app/me/advancement/badges/page")).default,
  "/me/advancement/standups": (await import("@/app/me/advancement/standups/page")).default,
} satisfies Record<AdvancementPath, unknown>;
type DashboardPage = keyof typeof DASHBOARD_PAGES;

const as = (who: Person | null) => (reader = who && { id: ids[who], roles: PEOPLE[who], ...EVERY_STAFF_ACCESS });
const about = (who: Person) => ({ params: Promise.resolve({ id: addresses[who] }) });
/** Everything a page is made of, as text, or how it ended without one. */
const text = (page: Promise<unknown>) => page.then((made) => JSON.stringify(made), (error: Error) => error.message);
const profile = (who: Person | null, of: Person = "ana") => (as(who), text(ProfilePage(about(of))));
const fellowPage = (who: Person | null, of: Person = "ana", id = addresses[of]) => (as(who), text(FellowPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) })));
const advancement = (who: Person | null, page: AdvancementPath) => (as(who), text(ADVANCEMENT_PAGES[page]({ searchParams: Promise.resolve({}) })));
const dashboard = (who: Person | null, page: DashboardPage) => (as(who), text(DASHBOARD_PAGES[page]({ searchParams: Promise.resolve({}) })));
const see = (visibility: ProfileVisibility) => db.profile.update({ where: { id: profileId }, data: { visibility } });

const HOMEWORK = `homework-${RUN}`;
const KEY = `key-${RUN}-ana`;

beforeAll(async () => {
  for (const [name, [role, ...extraRoles]] of Object.entries(PEOPLE) as [Person, readonly Role[]][]) {
    const track = name === "dataTa" ? ("DATA_SCIENCE" as const) : ("WEB_DEV" as const);
    const teachingTracks = extraRoles.includes("TA") ? { create: { ta: [track] } } : role === "INSTRUCTOR" || extraRoles.includes("INSTRUCTOR") ? { create: { instructor: [track] } } : undefined;
    ids[name] = (await db.user.create({ data: { name, email: `page-${name}-${RUN}@ctp-test.example`, role, extraRoles, teachingTracks, ...(role === "STAFF" && { staffAccess: { create: { staffRoles: ["WEB_DEV" as const] } } }) } })).id;
    const made = await db.profile.create({ data: { userId: ids[name], visibility: "PUBLIC" } });
    addresses[name] = made.publicId;
    if (name === "ana") profileId = made.id;
  }
  cohortId = (await db.cohort.create({ data: { name: RUN, ...twoSemesters(`page-${RUN}`) } })).id;
  await db.cohortMembership.create({ data: { userId: ids.ana, cohortId, role: "FELLOW", ...withTracks(cohortId, { SPRING: "WEB_DEV" }) } });
  const member = (name: Person, role: "FELLOW" | "TA" | "INSTRUCTOR") => ({ githubLogin: `${name}-${RUN}`.toLowerCase(), role, userId: ids[name] });
  await db.section.create({ data: { ...inSemester(cohortId), name: "Friday", slug: "friday", members: { create: [member("ana", "FELLOW"), member("ta", "TA"), member("instructor", "INSTRUCTOR"), member("staffInstructor", "INSTRUCTOR")] } } });
  await db.section.create({ data: { ...inSemester(cohortId), name: "Tuesday", slug: "tuesday", members: { create: [member("ben", "FELLOW"), member("otherTa", "TA")] } } });
  await db.section.create({ data: { ...inSemester(cohortId), name: "Data", slug: "data", track: "DATA_SCIENCE", members: { create: member("dataTa", "TA") } } });
  await db.homeworkItem.create({ data: { ...inSemester(cohortId), week: 1, position: 1, slug: "code", kind: "CODE", sheetHeading: "code", versions: { create: { number: 1, title: HOMEWORK, prompt: "Say it", contentHash: "code", publishedAt: new Date("2026-01-01") } } } });
  await db.badge.createMany({ data: [{ userId: ids.ana, kind: "DEVOPS", shown: false }, { userId: ids.ana, kind: "TPM", shown: true }] });
  await db.routerKey.createMany({ data: [{ routerId: `${RUN}-ana`, kind: "CODE", userId: ids.ana }, { routerId: `${RUN}-ana-models`, kind: "MODELS", userId: ids.ana }, { routerId: `${RUN}-ben`, kind: "CODE", userId: ids.ben }, { routerId: `${RUN}-ben-models`, kind: "MODELS", userId: ids.ben }] });
});
beforeEach(async () => {
  routerAsked = 0;
  await see("PUBLIC");
});
afterAll(async () => {
  await db.cohort.deleteMany({ where: { id: cohortId } });
  await db.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  await prisma.$disconnect();
});

const EVERYONE = [null, ...(Object.keys(PEOPLE) as Person[])];

describe("a profile", () => {
  it.each(EVERYONE)("has nothing private for %s, whoever that is", async (who) => {
    const seen = await profile(who);
    expect(seen).toContain('"TPM"');
    for (const hidden of [HOMEWORK, `key-${RUN}`, "DEVOPS", "DevOps", "@ctp-test.example"]) expect(seen).not.toContain(hidden);
    // The router isn't even asked.
    expect(routerAsked).toBe(0);
  });

  it("has a link to the private page only for the people who look after them, and says what they find", async () => {
    const link = async (who: Person | null) => /"privatePage":(null|{.*?})/.exec(await profile(who))![1]!;
    for (const [who, words] of [["ta", "Homework"], ["otherTa", "Homework"], ["instructor", "Homework"], ["staff", "AI help"], ["staffInstructor", "Homework and AI help"]] as const) {
      expect(JSON.parse(await link(who))).toEqual({ href: `/fellows/${addresses.ana}`, text: words });
    }
    for (const who of [null, "ana", "ben", "dataTa", "partner", "noRole"] as const) expect(await link(who)).toBe("null");
  });

  it("is the same for its owner, apart from who sees it", async () => {
    const same = (seen: string) => seen.replace(/"isOwner":(true|false)/, "").replace(/"visibilityNote":(null|"[^"]*")/, "");
    expect(same(await profile("ana"))).toBe(same(await profile("ben")));
    expect(await profile("ana")).toContain('"visibilityNote":"anyone, including signed-out visitors"');
  });
});

describe("a fellow's page", () => {
  /** What someone finds there: the level with the entries, the homework, and the AI help. */
  const parts = async (who: Person | null, of?: Person, id?: string) => {
    const seen = await fellowPage(who, of, id);
    return seen.startsWith("{") ? [...(seen.includes('"fellow":{') ? ["level"] : []), ...(seen.includes(HOMEWORK) ? ["homework"] : []), ...(seen.includes(KEY) ? ["help"] : [])] : seen;
  };

  it("has the homework for TAs, with the level for instructors, and the level and the AI help for staff", async () => {
    for (const visibility of ["PUBLIC", "PLATFORM"] as const) {
      await see(visibility);
      expect(await parts("ta")).toEqual(["homework"]);
      expect(await parts("otherTa")).toEqual(["homework"]);
      expect(await parts("instructor")).toEqual(["level", "homework"]);
      expect(await parts("staff")).toEqual(["level", "help"]);
      expect(await parts("staffInstructor")).toEqual(["level", "homework", "help"]);
    }
  });

  it("isn't there for anyone else, however public the profile is", async () => {
    for (const who of ["ben", "dataTa", "partner", "noRole"] as const) for (const id of [addresses.ana, ids.ana]) expect(await parts(who, "ana", id)).toBe("not found");
    expect(await parts(null)).toBe("to sign-in");
    expect(routerAsked).toBe(0);
  });

  it("has no homework for a TA or an instructor who can't open the profile. An instructor still decides about the level", async () => {
    await see("PRIVATE");
    for (const who of ["ta", "instructor"] as const) expect(await profile(who)).toBe("not found");
    for (const id of [addresses.ana, ids.ana]) {
      expect(await parts("ta", "ana", id)).toBe("not found");
      expect(await parts("instructor", "ana", id)).toEqual(["level"]);
    }
    // And no link to a profile that wouldn't open.
    expect(await fellowPage("instructor")).toContain('"profileId":null');
    expect(await parts("staff")).toEqual(["level", "help"]);
    expect(await parts("staffInstructor")).toEqual(["level", "homework", "help"]);
  });

  it("has no homework for a TA while the account is suspended, like the profile", async () => {
    await db.user.update({ where: { id: ids.ana }, data: { status: "SUSPENDED" } });
    try {
      expect(await parts("ta")).toBe("not found");
      expect(await parts("staff")).toContain("help");
    } finally {
      await db.user.update({ where: { id: ids.ana }, data: { status: "ACTIVE" } });
    }
  });

  it("sends the fellow to their dashboard, and isn't there for people who aren't fellows", async () => {
    expect(await parts("ana")).toBe("to /me");
    for (const of of ["ta", "partner"] as const) for (const who of ["staff", "staffInstructor"] as const) expect(await parts(who, of)).toBe("not found");
  });

  it("has the keys of this fellow only, and never a token", async () => {
    const seen = await fellowPage("staff");
    for (const theirs of [`${KEY}"`, `${KEY}-models"`]) expect(seen).toContain(theirs);
    for (const other of [`${RUN}-ben"`, `${RUN}-ben-models"`]) expect(seen).not.toContain(other);
    expect(seen).not.toMatch(/token["_ ]*:|authorization|admin\/keys/i);
  });

  it("is linked from the homework table only where it opens", async () => {
    const { fellowAddresses } = await import("./private-page");
    const link = async (who: Person) => { as(who); return (await fellowAddresses(db, { githubLogin: null, dropped: false, ...reader! }, [ids.ana], new Date())).get(ids.ana); };
    for (const who of ["ta", "instructor", "staff"] as const) expect(await link(who)).toBe(addresses.ana);
    await see("PRIVATE");
    expect(await link("ta")).toBeUndefined();
    expect(await link("staff")).toBe(addresses.ana);
  });
});

describe("the dashboard", () => {
  it("gives a fellow their own keys and logs, each on its page, and nothing about anyone else's", async () => {
    const mine = { overview: [], ai: [`${KEY}"`, `${KEY}-models"`, HOMEWORK] } satisfies Record<Exclude<DashboardPage, "homework">, string[]>;
    for (const page of Object.keys(mine) as (keyof typeof mine)[]) {
      const own = await dashboard("ana", page);
      for (const [where, words] of Object.entries(mine)) for (const each of words) if (where === page) expect(own).toContain(each);
      expect(own).toContain('"/me/ai"');
      expect(own).not.toContain(`${RUN}-ben`);
      expect(own).not.toMatch(/token["_ ]*:|authorization|admin\/keys/i);
    }
  });

  it("gives a fellow every page about their advancement, with their badges on one of them", async () => {
    const each = Object.keys(ADVANCEMENT_PAGES) as AdvancementPath[];
    for (const page of each) {
      const own = await advancement("ana", page);
      // Each has the way to the others.
      for (const other of each) expect(own).toContain(`"${other}"`);
      expect(own).toContain(`"current":"${page}"`);
      expect(own).not.toContain(`${RUN}-ben`);
      for (const badge of ['"DevOps"', '"TPM"']) expect(own.includes(badge)).toBe(page === "/me/advancement/badges");
    }
  });

  it("has none of them for anyone else, and asks for a sign-in first", async () => {
    for (const page of Object.keys(ADVANCEMENT_PAGES) as AdvancementPath[]) {
      for (const who of ["ta", "instructor", "staff", "partner"] as const) expect(await advancement(who, page)).toBe("to /me");
      expect(await advancement(null, page)).toBe("to sign-in");
    }
  });

  it("sends a fellow who's in a section to their homework", async () => {
    expect(await dashboard("ana", "homework")).toBe("to /homework");
  });

  it("asks the router only for the page about their AI", async () => {
    for (const page of ["overview", "homework"] as const) await dashboard("ana", page);
    await advancement("ana", "/me/advancement/badges");
    expect(routerAsked).toBe(0);
    await dashboard("ana", "ai");
    expect(routerAsked).toBe(1);
  });

  it.each(["ta", "otherTa", "instructor", "staff", "staffInstructor", "partner"] as const)("has none of a fellow's pages for %s, and no homework or key of one", async (who) => {
    const seen = await dashboard(who, "overview");
    expect(seen).toContain('"/me"');
    // The page about their AI has the keys, for whoever can have one. A partner can't.
    expect(seen.includes('"/me/ai"')).toBe(who !== "partner");
    // The badges of all teams are for whoever teaches there and for staff.
    expect(seen.includes('"/me/teams"')).toBe(who !== "partner");
    for (const hidden of [/"\/me\/(?!(?:ai|teams|teams\/work|teams\/timeline)")/, HOMEWORK, `key-${RUN}`]) expect(seen).not.toMatch(hidden);
    expect(await dashboard(who, "homework")).toBe("to /me");
  });

  it("has only the keys on the page about their AI for whoever isn't a fellow", async () => {
    for (const who of ["ta", "instructor", "staff"] as const) {
      const seen = await dashboard(who, "ai");
      expect(seen).toContain('"limitsElsewhere":false');
      for (const hidden of [HOMEWORK, `key-${RUN}`, '"logs"', '"use"']) expect(seen).not.toContain(hidden);
    }
    expect(await dashboard("partner", "ai")).toBe("to /me");
  });

  it("sends someone who'd only have their account on it to the directory", async () => {
    expect(await dashboard("noRole", "overview")).toBe("to /directory");
  });

  it("needs someone who's signed in", async () => {
    for (const page of Object.keys(DASHBOARD_PAGES) as DashboardPage[]) expect(await dashboard(null, page)).toBe("to sign-in");
  });
});

it("has someone with every role that can sign in", () => {
  expect(new Set(Object.values(PEOPLE).flat())).toEqual(new Set(ROLES));
});
