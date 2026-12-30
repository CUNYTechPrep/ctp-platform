import { describe, expect, it } from "vitest";

import { classifyConsole, judgeApi, judgePage } from "./checks.mjs";
import { page, redirect, status } from "./expect.mjs";

const robots = "noindex, nofollow, noarchive";

const clean = { error: null, navigations: [{ status: 200, url: "http://x/", location: null, robots }], finalStatus: 200, console: [], pageErrors: [], failedRequests: [], badResponses: [], externalRequests: [], dom: { errorBoundary: false, notFound: false, dark: false } };
// Each answer has the header unless a test says otherwise.
const obs = (patch) => ({ ...clean, ...patch, navigations: (patch.navigations ?? clean.navigations).map((nav) => ({ robots, ...nav })) });

describe("classifyConsole", () => {
  it("fails on console errors and hydration messages", () => {
    expect(classifyConsole({ type: "error", text: "boom" })).toEqual({ kind: "console error", text: "boom" });
    expect(classifyConsole({ type: "error", text: "Minified React error #418; visit" })?.kind).toBe("hydration");
    expect(classifyConsole({ type: "warning", text: "Warning: Text content does not match server-rendered HTML" })?.kind).toBe("hydration");
  });
  it("fails on React warnings but not other warnings or logs", () => {
    expect(classifyConsole({ type: "warning", text: "Warning: Each child should have a key" })?.kind).toBe("react warning");
    expect(classifyConsole({ type: "warning", text: "deprecated thing" })).toBeNull();
    expect(classifyConsole({ type: "log", text: "hello" })).toBeNull();
  });
  it("applies the hydration pattern to errors and warnings only, not to info or log lines", () => {
    expect(classifyConsole({ type: "info", text: "hydration complete" })).toBeNull();
    expect(classifyConsole({ type: "log", text: "hydration complete" })).toBeNull();
    expect(classifyConsole({ type: "debug", text: "Minified React error #418" })).toBeNull();
  });
  it("ignores browser resource noise, which is reported from the request events", () => {
    expect(classifyConsole({ type: "error", text: "Failed to load resource: the server responded with a status of 404 ()" })).toBeNull();
  });
});

describe("judgePage", () => {
  it("passes a clean page that loads", () => {
    expect(judgePage({ expect: page(), scheme: "light", obs: obs({}) })).toEqual({ ok: true, reasons: [] });
  });
  it("fails a page that was expected to load but redirected", () => {
    const r = judgePage({ expect: page(), scheme: "light", obs: obs({ navigations: [{ status: 307, url: "u", location: "/sign-in?next=%2Fme" }] }) });
    expect(r.ok).toBe(false);
    expect(r.reasons[0]).toMatch(/got a redirect \(307\)/);
  });
  it("fails a page that loads with 200 and then navigates to an HTTP error during the settle wait", () => {
    const late = obs({ navigations: [{ status: 200, url: "http://x/people", location: null }, { status: 500, url: "http://x/people/late", location: null }] });
    const r = judgePage({ expect: page(), scheme: "light", obs: late });
    expect(r.ok).toBe(false);
    expect(r.reasons).toEqual(["navigated during load to HTTP 500: http://x/people/late"]);
  });
  it("judges a later navigation that follows a redirect chain", () => {
    const chain = obs({
      navigations: [
        { status: 307, url: "http://x/", location: "/people" },
        { status: 200, url: "http://x/people", location: null },
        { status: 503, url: "http://x/people?again", location: null },
      ],
    });
    expect(judgePage({ expect: redirect("/people"), scheme: "light", obs: chain }).reasons).toEqual(["navigated during load to HTTP 503: http://x/people?again"]);
  });
  it("keeps an expected initial refusal and passes when later navigations succeed", () => {
    const denied = obs({ navigations: [{ status: 403, url: "u", location: null }, { status: 200, url: "u2", location: null }], finalStatus: 403 });
    expect(judgePage({ expect: status(403), scheme: "light", obs: denied }).ok).toBe(true);
  });
  it("checks a refusal status exactly", () => {
    const denied = obs({ navigations: [{ status: 403, url: "u", location: null }], finalStatus: 403 });
    expect(judgePage({ expect: status(403), scheme: "light", obs: denied }).ok).toBe(true);
    expect(judgePage({ expect: status(403), scheme: "light", obs: obs({}) }).reasons).toEqual(["expected HTTP 403, got 200"]);
  });
  it("checks the redirect target path, then that the target loads", () => {
    const toSignIn = obs({ navigations: [{ status: 307, url: "u", location: "/sign-in?next=%2Fme" }], finalStatus: 200 });
    expect(judgePage({ expect: redirect("/sign-in"), scheme: "light", obs: toSignIn }).ok).toBe(true);
    expect(judgePage({ expect: redirect("/"), scheme: "light", obs: toSignIn }).reasons[0]).toMatch(/expected a redirect to \/, got/);
    const broken = obs({ navigations: [{ status: 307, url: "u", location: "/sign-in" }], finalStatus: 500 });
    expect(judgePage({ expect: redirect("/sign-in"), scheme: "light", obs: broken }).reasons[0]).toMatch(/answered HTTP 500/);
  });
  it("checks that a redirect target refuses, when it should", () => {
    const refused = obs({ navigations: [{ status: 307, url: "u", location: "/fellows" }], finalStatus: 403 });
    expect(judgePage({ expect: redirect("/fellows", 403), scheme: "light", obs: refused }).ok).toBe(true);
    expect(judgePage({ expect: redirect("/fellows"), scheme: "light", obs: refused }).ok).toBe(false);
    expect(judgePage({ expect: redirect("/fellows", 403), scheme: "light", obs: { ...refused, finalStatus: 200 } }).reasons).toEqual(["expected HTTP 403 from redirect target /fellows, got 200"]);
  });
  it("fails on every kind of page error the gate names", () => {
    const r = judgePage({
      expect: page(),
      scheme: "light",
      obs: obs({
        console: [{ type: "error", text: "boom" }],
        pageErrors: ["Hydration failed", "kaboom"],
        failedRequests: ["GET http://x/y (net::ERR_CONNECTION_REFUSED)"],
        badResponses: ["500 for GET http://x/api"],
        externalRequests: ["https://fonts.example/x.woff2"],
        dom: { errorBoundary: true, notFound: true, dark: false },
      }),
    });
    const text = r.reasons.join("\n");
    for (const part of ["console error: boom", "hydration error: Hydration failed", "uncaught page error: kaboom", "failed request", "unexpected HTTP 500", "another origin", "[data-error-boundary]", "[data-not-found]"]) {
      expect(text).toContain(part);
    }
  });
  it("accepts the not-found page only when a 404 is expected", () => {
    const nf = obs({ navigations: [{ status: 404, url: "u", location: null }], finalStatus: 404, dom: { errorBoundary: false, notFound: true, dark: false } });
    expect(judgePage({ expect: status(404), scheme: "light", obs: nf }).ok).toBe(true);
  });
  it("checks that the theme applied", () => {
    expect(judgePage({ expect: page(), scheme: "dark", obs: obs({}) }).reasons).toEqual(["theme not applied: expected the dark class on <html>"]);
    expect(judgePage({ expect: page(), scheme: "dark", obs: obs({ dom: { errorBoundary: false, notFound: false, dark: true } }) }).ok).toBe(true);
  });
  it("fails a page that search engines may list", () => {
    const open = obs({ navigations: [{ status: 200, url: "http://x/people/1", location: null, robots: null }] });
    expect(judgePage({ expect: page(), scheme: "light", obs: open }).reasons).toEqual(["no X-Robots-Tag: noindex on http://x/people/1"]);
  });
  it("reports a page that did not load", () => {
    expect(judgePage({ expect: page(), scheme: "light", obs: obs({ error: "timeout", navigations: [], finalStatus: null, dom: null }) }).reasons[0]).toMatch(/did not load: timeout/);
  });
});

describe("judgeApi", () => {
  it("compares the status", () => {
    expect(judgeApi({ expect: status(401), status: 401, robots }).ok).toBe(true);
    expect(judgeApi({ expect: status(401), status: 200 }).reasons).toEqual(["expected HTTP 401, got 200"]);
  });
  it("fails an answer that search engines may list", () => {
    expect(judgeApi({ expect: status(401), status: 401, robots: null }).reasons).toEqual(["no X-Robots-Tag: noindex"]);
  });
  it("reports a request that failed and skips skipped checks", () => {
    expect(judgeApi({ expect: status(200), error: "socket hang up" }).reasons[0]).toMatch(/request failed/);
    expect(judgeApi({ expect: { kind: "skip", reason: "x" }, status: 500 }).ok).toBe(true);
  });
});
