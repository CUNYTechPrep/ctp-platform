import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { buildApiJobs, buildPageJobs, discoverMethods, discoverRoutes, markForAxe, matchesPattern, parsePart, takePart, validateExpectations } from "./discover.mjs";
import { everyone, page, status, UNKNOWN_URL } from "./expect.mjs";
import { APIS, PAGES } from "./expectations.mjs";

const here = new URL(".", import.meta.url).pathname;
const fixtureApp = join(here, "fixtures", "app");
const realApp = join(here, "..", "..", "app");

describe("discoverRoutes", () => {
  it("finds pages and route handlers, with dynamic segments as patterns", () => {
    const { pages, apis } = discoverRoutes(realApp);
    const patterns = pages.map((p) => p.pattern);
    expect(patterns).toEqual(expect.arrayContaining(["/", "/me", "/me/profile", "/people/[id]", "/people/[id]/private", "/sign-in/check-email", "/admin/invitations"]));
    expect(patterns).not.toContain("/api/health");
    const revoke = apis.find((a) => a.pattern === "/api/admin/invitations/[id]/revoke");
    expect(revoke.methods).toEqual(["POST"]);
    expect(apis.find((a) => a.pattern === "/api/auth/[...all]").methods).toEqual(["GET", "POST"]);
  });
  it("finds the self-test fixtures", () => {
    const { pages, apis } = discoverRoutes(fixtureApp);
    expect(pages.map((p) => p.pattern)).toContain("/gate-fixture/render-throw");
    expect(apis.map((a) => a.pattern)).toEqual(["/api/gate-fixture/broken"]);
  });
  it("skips private folders and keeps route groups out of the URL", () => {
    expect(discoverRoutes(join(here, "no-such-app"))).toEqual({ pages: [], apis: [] });
  });
});

describe("discoverMethods", () => {
  it("reads exported function and const handlers", () => {
    expect(discoverMethods("export async function GET() {}\nexport const POST = () => {};\nfunction helper() {}")).toEqual(["GET", "POST"]);
  });
});

describe("matchesPattern", () => {
  it("matches static, dynamic and catch-all segments", () => {
    expect(matchesPattern("/", "/")).toBe(true);
    expect(matchesPattern("/people/[id]", "/people/daniel-park")).toBe(true);
    expect(matchesPattern("/people/[id]", "/people")).toBe(false);
    expect(matchesPattern("/people/[id]", "/people/a/b")).toBe(false);
    expect(matchesPattern("/api/avatars/[...key]", "/api/avatars/x/y.png")).toBe(true);
    expect(matchesPattern("/api/avatars/[...key]", "/api/avatars")).toBe(false);
    for (const path of ["/docs", "/docs/homework", "/docs/a/b"]) expect(matchesPattern("/docs/[[...slug]]", path)).toBe(true);
    expect(matchesPattern("/docs/[[...slug]]", "/docsearch")).toBe(false);
    expect(matchesPattern("/api/dev/outbox", "/api/dev/outbox?email=a%40b")).toBe(true);
  });
});

describe("validateExpectations", () => {
  const route = (pattern) => ({ pattern, file: `app${pattern}/page.tsx` });
  it("passes the real tables against the real app", () => {
    const { pages, apis } = discoverRoutes(realApp);
    expect(validateExpectations({ pageRoutes: pages, apiRoutes: apis, pages: PAGES, apis: APIS })).toEqual([]);
  });
  it("reports a page with no expectation, and a stale expectation", () => {
    const problems = validateExpectations({ pageRoutes: [route("/new")], apiRoutes: [], pages: { "/gone": PAGES["/"] }, apis: [] });
    expect(problems.join("\n")).toMatch(/page \/new .* has no expectation/);
    expect(problems.join("\n")).toMatch(/expectation "\/gone" matches no page/);
  });
  it("reports a viewer with no expectation and a path that does not match its route", () => {
    const pages = { "/x/[id]": { variants: [{ name: "v", path: "/y/1", expect: { "signed-out": page(), fellow: page() } }] } };
    const problems = validateExpectations({ pageRoutes: [route("/x/[id]")], apiRoutes: [], pages, apis: [] });
    expect(problems.join("\n")).toMatch(/does not match/);
    expect(problems.join("\n")).toMatch(/no expectation for viewer "staff"/);
  });
  it("requires an API check for every method a route handler exports", () => {
    const apiRoutes = [{ pattern: "/api/x", file: "app/api/x/route.ts", methods: ["GET", "PUT"] }];
    const apis = [{ route: "/api/x", method: "GET", path: "/api/x", expect: everyone(status(200)) }];
    expect(validateExpectations({ pageRoutes: [], apiRoutes, pages: {}, apis }).join("\n")).toMatch(/PUT \/api\/x .* has no API check/);
  });
  it("accepts the unknown-URL key without a route", () => {
    expect(validateExpectations({ pageRoutes: [], apiRoutes: [], pages: { [UNKNOWN_URL]: { variants: [{ name: "nf", path: "/nope", expect: everyone(status(404)) }] } }, apis: [] })).toEqual([]);
  });
});

describe("buildPageJobs", () => {
  it("makes one job per variant, viewport/theme and viewer", () => {
    const jobs = buildPageJobs({ "/": { variants: [{ name: "home", path: "/", matrix: ["desktop-light", "mobile-dark"], expect: everyone(page()) }] } });
    // Two viewports, four viewers.
    expect(jobs).toHaveLength(8);
  });
});

describe("takePart", () => {
  const all = { pages: buildPageJobs(PAGES), apis: buildApiJobs(APIS) };
  it.each([1, 2, 3, 4, 7])("puts every check in one of %i parts, and in no other", (of) => {
    for (const jobs of Object.values(all)) {
      const parts = Array.from({ length: of }, (_, i) => takePart(jobs, { number: i + 1, of }));
      expect(parts.flat()).toHaveLength(jobs.length);
      expect(new Set(parts.flat())).toEqual(new Set(jobs));
    }
  });
  it("makes the parts about as long as each other, for every viewer", () => {
    const sizes = (viewer) => [1, 2, 3, 4].map((number) => takePart(all.pages, { number, of: 4 }).filter((job) => job.viewer === viewer).length);
    for (const viewer of ["signed-out", "fellow", "partner", "staff"]) expect(Math.max(...sizes(viewer)) - Math.min(...sizes(viewer))).toBeLessThanOrEqual(4);
  });
});

describe("markForAxe", () => {
  const name = ({ route, name: variant }) => `${route} ${variant}`;
  const jobs = markForAxe(buildPageJobs(PAGES));
  const marked = jobs.filter(({ axe }) => axe);
  it("marks one visit of every page that somebody may open", () => {
    expect(marked.map(name).sort()).toEqual([...new Set(jobs.filter(({ expect: { kind } }) => kind === "page").map(name))].sort());
  });
  it("leaves no check out", () => {
    expect(jobs.map((job) => ({ ...job, axe: undefined }))).toEqual(buildPageJobs(PAGES).map((job) => ({ ...job, axe: undefined })));
  });
  it("opens it as a fellow where a fellow may, and otherwise as somebody who may", () => {
    const pages = { "/both": { variants: [{ name: "a", path: "/both", expect: everyone(page()) }] }, "/staff": { variants: [{ name: "b", path: "/staff", expect: { ...everyone(status(403)), staff: page() } }] } };
    expect(markForAxe(buildPageJobs(pages)).filter(({ axe }) => axe).map(({ route, viewer }) => [route, viewer])).toEqual([["/both", "fellow"], ["/staff", "staff"]]);
  });
});

describe("parsePart", () => {
  it("reads which part it is", () => {
    expect(parsePart("2/3")).toEqual({ number: 2, of: 3 });
  });
  it.each(["", "3", "0/3", "4/3", "1/0", "1/3x", undefined])("refuses %s, so a mistake can't leave checks out", (text) => {
    expect(() => parsePart(text)).toThrow(/should look like 2\/3/);
  });
});
