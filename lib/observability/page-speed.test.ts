import { describe, expect, it, vi } from "vitest";

import { appRoutes } from "../../scripts/routes/plugin";
import { countPageSpeed, tellPattern } from "./page-speed";

const routes = appRoutes();
const ID = "0b1f6a52-7c1e-4d07-9a0b-7f1f5f3c2d11";
const TIMES = { firstContent: 640, mainContent: 1210, response: 48 };

const bindings = (success = true) => ({ USAGE: { writeDataPoint: vi.fn() }, PAGE_SPEED_LIMIT: { limit: vi.fn(async () => ({ success })) } });
const sent = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("https://example.org/api/page-speed", { method: "POST", headers: { "sec-fetch-site": "same-origin", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });

describe("the pattern that a page gets", () => {
  const html = (status = 200, type = "text/html; charset=utf-8") => new Response("", { status, headers: { "content-type": type } });
  const told = (path: string, response = html(), env: unknown = bindings(), method = "GET") => tellPattern(response, new Request(`https://example.org${path}`, { method }), env, routes).headers.get("server-timing");

  it("is the kind of page, and never the address", () => {
    expect(told(`/people/${ID}?q=ana`)).toBe('page;desc="/people/[id]"');
    expect(told("/")).toBe('page;desc="/"');
    expect(told("/docs/your-account")).toBe('page;desc="/docs/[[...slug]]"');
  });

  it("isn't there for anything but a page that opened", () => {
    for (const answer of [told("/me", html(404)), told("/me", html(200, "text/x-component")), told("/me", html(), bindings(), "POST"), told("/wp-login.php")]) expect(answer).toBeNull();
  });

  it("isn't there where nothing is counted, so a browser measures nothing", () => {
    const { USAGE, PAGE_SPEED_LIMIT } = bindings();
    for (const env of [undefined, {}, { USAGE }, { PAGE_SPEED_LIMIT }]) expect(told("/me", html(), env)).toBeNull();
  });
});

describe("what a browser sends", () => {
  const count = async (request: Request, env = bindings()) => {
    const response = await countPageSpeed(request, env, routes);
    // The same answer to everything.
    expect([response.status, await response.text()]).toEqual([204, ""]);
    return env.USAGE.writeDataPoint.mock.calls.map(([point]) => point as unknown);
  };

  it("is counted by the kind of page, without who or where", async () => {
    const points = await count(sent({ page: "/people/[id]", ...TIMES }, { cookie: "session=1", "user-agent": "x", "cf-connecting-ip": "192.0.2.1" }));
    expect(points).toEqual([
      { indexes: ["browser /people/[id]"], blobs: ["/people/[id]", "browser", "firstContent", ""], doubles: [640] },
      { indexes: ["browser /people/[id]"], blobs: ["/people/[id]", "browser", "mainContent", ""], doubles: [1210] },
      { indexes: ["browser /people/[id]"], blobs: ["/people/[id]", "browser", "response", ""], doubles: [48] },
    ]);
  });

  it("can leave out what it couldn't measure", async () => {
    expect(await count(sent({ page: "/me", firstContent: 300 }))).toHaveLength(1);
  });

  it.each([
    ["a real address", { page: `/people/${ID}`, ...TIMES }],
    ["a page that isn't ours", { page: "/wp-login.php", ...TIMES }],
    ["a change", { page: "/api/me/profile", ...TIMES }],
    ["no page", TIMES],
    ["something else with it", { page: "/me", ...TIMES, name: "Ana Ruiz" }],
    ["a text for a time", { page: "/me", firstContent: "640" }],
    ["a time below zero", { page: "/me", firstContent: -1 }],
    ["part of a millisecond", { page: "/me", firstContent: 0.5 }],
    ["a time over a minute", { page: "/me", firstContent: 60_001 }],
    ["a list", ["/me", 640]],
    ["nothing", "null"],
    ["something that isn't JSON", "page=/me"],
    ["something long", `${JSON.stringify({ page: "/me", ...TIMES })}${" ".repeat(500)}`],
    ["no text", ""],
  ])("isn't counted when it's %s", async (_what, body) => {
    const env = bindings();
    expect(await count(sent(body), env)).toEqual([]);
    expect(env.PAGE_SPEED_LIMIT.limit).not.toHaveBeenCalled();
  });

  it("isn't counted from another site, or from something that isn't a browser", async () => {
    for (const site of ["cross-site", "same-site", "none", ""]) expect(await count(sent({ page: "/me", ...TIMES }, { "sec-fetch-site": site }))).toEqual([]);
  });

  it("has a limit for each kind of page, and the limit isn't told whose it is", async () => {
    const full = bindings(false);
    expect(await count(sent({ page: "/me", ...TIMES }, { "cf-connecting-ip": "192.0.2.1" }), full)).toEqual([]);
    expect(full.PAGE_SPEED_LIMIT.limit.mock.calls).toEqual([[{ key: "/me" }]]);
  });

  it("never fails: without the bindings, or when counting does", async () => {
    expect((await countPageSpeed(sent({ page: "/me", ...TIMES }), {}, routes)).status).toBe(204);
    const broken = bindings();
    broken.PAGE_SPEED_LIMIT.limit.mockRejectedValue(new Error("busy"));
    expect(await count(sent({ page: "/me", ...TIMES }), broken)).toEqual([]);
  });
});
