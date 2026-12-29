import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

import { appRoutes } from "../../scripts/routes/plugin";
import { countUse, patternOf, usagePoint } from "./usage";

const routes = appRoutes();
const get = (path: string, headers: Record<string, string> = {}, method = "GET") => new Request(`https://example.org${path}`, { method, headers });
const ID = "0b1f6a52-7c1e-4d07-9a0b-7f1f5f3c2d11";

describe("the pattern of an address", () => {
  it.each([
    ["/", "/"],
    [`/people/${ID}`, "/people/[id]"],
    [`/people/${ID}/private`, "/people/[id]/private"],
    ["/people/me", "/people/me"],
    ["/docs", "/docs/[[...slug]]"],
    ["/docs/a/b", "/docs/[[...slug]]"],
    ["/nowhere/at/all", null],
  ])("%s is %s", (path, pattern) => expect(patternOf(path, routes.pages)).toBe(pattern));
});

describe("what counts as a use", () => {
  it("is a page someone opened, also inside the app", () => {
    expect(usagePoint(get(`/people/${ID}?q=ana`), 200, 12.4, routes)).toEqual({ route: "/people/[id]", kind: "page", method: "GET", result: "ok", ms: 12 });
    expect(usagePoint(get(`/people/${ID}.rsc`, { rsc: "1" }), 200, 5, routes)?.route).toBe("/people/[id]");
  });

  it("is something someone did", () => {
    expect(usagePoint(get("/api/me/profile", {}, "PUT"), 422, 3, routes)).toEqual({ route: "/api/me/profile", kind: "action", method: "PUT", result: "refused", ms: 3 });
  });

  it("isn't a page the browser gets ahead of time, a picture, a search or someone else's address", () => {
    expect(usagePoint(get("/me", { "next-router-prefetch": "1" }), 200, 1, routes)).toBeNull();
    expect(usagePoint(get("/me", { "sec-purpose": "prefetch;prerender" }), 200, 1, routes)).toBeNull();
    for (const path of ["/api/avatars/x/y", "/api/docs-search?query=ana", "/wp-login.php"]) expect(usagePoint(get(path), 200, 1, routes)).toBeNull();
  });
});

describe("the count", () => {
  it("has only the pattern, the method, how it went and how long it took", () => {
    const writeDataPoint = vi.fn();
    countUse({ writeDataPoint }, get(`/people/${ID}?q=ana`, { cookie: "session=1", "user-agent": "x", "cf-connecting-ip": "192.0.2.1" }), 404, 7, routes);
    expect(writeDataPoint.mock.calls).toEqual([[{ indexes: ["/people/[id]"], blobs: ["/people/[id]", "page", "GET", "refused"], doubles: [7] }]]);
  });

  it("never gets in the way: without the binding, or when writing fails", () => {
    expect(() => countUse(undefined, get("/me"), 200, 1, routes)).not.toThrow();
    expect(() => countUse({ writeDataPoint: () => { throw new Error("full"); } }, get("/me"), 200, 1, routes)).not.toThrow();
  });
});

describe("the settings of each deployed Worker", () => {
  const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8").replace(/^\s*\/\/.*$/gm, "")) as { observability?: unknown; env: Record<string, { name: string; observability: Record<string, Record<string, unknown>>; vars: unknown }> };

  it("leave out what comes after the ? and the record of each request, and clean what's logged", () => {
    for (const { name, observability, vars } of Object.values(config.env)) {
      expect(observability).toMatchObject({ redact_query_string: true, logs: { enabled: true, invocation_logs: false }, issues: { enabled: true } });
      expect(vars).toMatchObject({ VINEXT_QUIET: "1", WORKER_NAME: name });
    }
  });

  it("has traces only on staging, and nothing on your own computer", () => {
    expect(config.env.production!.observability.traces!.enabled).toBe(false);
    expect(config.env.staging!.observability.traces!.enabled).toBe(true);
    expect(config.observability).toBeUndefined();
  });
});
