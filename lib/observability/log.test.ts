import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { onRequestError } from "../../instrumentation";
import { PROBLEMS } from "../problems";
import { guardConsole, logError, routeName, rowId } from "./log";

beforeEach(() => {
  vi.stubGlobal("__APP_ROUTES__", { pages: ["/people/[id]"], handlers: ["/api/health"] });
  vi.stubGlobal("__APP_VERSION__", "abc1234");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const spy = () => vi.spyOn(console, "error").mockImplementation(() => {});
const ID = "cmb1x2y3z0000abcdefgh1234";
const line = (problem: keyof typeof PROBLEMS, rest: object = {}) => [{ message: PROBLEMS[problem], problem, version: "abc1234", ...rest }];
const left = (field: string, looks: string, where = "router.change.refused") => line("log.private.left_out", { where, field, looks });

describe("the problems", () => {
  it("each have a name with parts, and a text of their own", () => {
    for (const name of Object.keys(PROBLEMS)) expect(name).toMatch(/^[a-z]+\.[a-z_]+\.[a-z_]+$/);
    expect(new Set(Object.values(PROBLEMS)).size).toBe(Object.keys(PROBLEMS).length);
  });
});

describe("logError", () => {
  it("writes one object, with the name of the problem, the version and the fields", () => {
    const log = spy();
    logError("router.change.refused", { status: 502, auditEntry: rowId(ID), auditEntries: [rowId(ID)!], event: "core.profile.viewed", route: routeName("/people/[id]"), method: undefined });
    logError("router.change.refused");
    expect(log.mock.calls).toEqual([line("router.change.refused", { status: 502, auditEntry: ID, auditEntries: [ID], event: "core.profile.viewed", route: "/people/[id]" }), line("router.change.refused")]);
  });

  it("writes an error in the same object, without its text", () => {
    const log = spy();
    logError("router.change.refused", { status: 500 }, Object.assign(new RangeError("Ana wrote this"), { code: "P2010" }));
    expect(log.mock.calls).toEqual([line("router.change.refused", { status: 500, error: "RangeError", code: "P2010", stack: "" })]);
  });

  // `pnpm typecheck` is the test here: each line has to be an error.
  it("doesn't compile with a text that could be someone's", () => {
    spy();
    const typed: string = "hello";
    // @ts-expect-error a problem that isn't on the list
    logError("something.else.broke");
    // @ts-expect-error a text from somewhere else
    logError(typed);
    // @ts-expect-error a field with a text from somewhere else
    logError("router.change.refused", { failure: typed });
    // @ts-expect-error an id that rowId() didn't look at
    logError("router.change.refused", { auditEntry: ID });
    // @ts-expect-error a field that isn't on the list
    logError("router.change.refused", { email: "x" });
  });

  it.each(Object.entries({ auditEntries: ["Ana"], auditEntry: "Ana", count: "Ana", event: "Ana", failure: "Ana", library: "Ana", method: "Ana", route: "/people/ana", routeType: "Ana", slack: "Ana", status: "Ana", team: "Ana" }))(
    "leaves out a short text that a cast got into %s, and says so",
    (field, value) => {
      const log = spy();
      logError("router.change.refused", { [field]: value } as never);
      expect(log.mock.calls).toEqual([left(field, Array.isArray(value) ? "not a text" : "other text"), line("router.change.refused")]);
    },
  );

  it("says where something was left out, which field and what kind, and never what", () => {
    const log = spy();
    logError("router.change.refused", { failure: "ana@example.com", "ana@example.com": 1, status: 7185551234 } as never, new Error("Key (email)=(ana@example.com)"));
    logError("no ana@example.com" as never);
    expect(log.mock.calls).toEqual([
      left("failure", "email"),
      left("a field that isn't on the list", "not a text"),
      left("status", "not a text"),
      line("router.change.refused", { error: "Error", stack: "" }),
      left("the text of the error", "email"),
      left("problem", "email", "a problem that isn't on the list"),
    ]);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/ana@|718/);
  });

  it("only takes an id of ours, and a page of ours", () => {
    expect([rowId(ID), rowId("ana@example.com"), rowId(null)]).toEqual([ID, null, null]);
    expect([routeName("/people/[id]"), routeName("/api/health"), routeName("/people/ana"), routeName(null)]).toEqual(["/people/[id]", "/api/health", null, null]);
  });
});

describe("an error that nothing caught", () => {
  const request = { method: "GET", path: "/people/ana?q=ana", headers: { cookie: "session=1" } };

  it("is logged with the page's pattern, and not with the address or the headers", () => {
    vi.stubEnv("VINEXT_QUIET", "1");
    const log = spy();
    onRequestError(new Error("ana"), request, { routePath: "/people/[id]", routeType: "render" });
    onRequestError(new Error("ana"), request, { routePath: "/people/ana", routeType: "ana" });
    const error = { error: "Error", stack: "" };
    expect(log.mock.calls).toEqual([line("app.error.uncaught", { route: "/people/[id]", method: "GET", routeType: "render", ...error }), line("app.error.uncaught", { route: null, method: "GET", ...error })]);
  });

  it("is left to vinext on your own computer", () => {
    vi.stubEnv("VINEXT_QUIET", "");
    const log = spy();
    onRequestError(new Error("boom"), request, {});
    expect(log).not.toHaveBeenCalled();
  });
});

// Last, because it stays on for the rest of the file.
describe("a console by itself, on a deployed Worker", () => {
  const written = vi.fn();
  const names = ["log", "info", "debug", "table", "dir", "dirxml", "trace", "warn", "group", "count", "timeLog", "assert"];
  const events = new Map<string, (event: object) => void>();
  const later = vi.fn();
  const target = { setTimeout: later as (...args: unknown[]) => void, console: { error: written, ...Object.fromEntries(names.map((name) => [name, vi.fn()])) } as Record<string, (...args: unknown[]) => void>, reportError: vi.fn() as (error: unknown) => void, addEventListener: (name: string, listener: (event: object) => void) => void events.set(name, listener) };
  const before = { ...target.console };
  const itself = (rest: object = {}) => line("log.console.by_itself", { library: "unknown", error: "Error", stack: "", ...rest });

  it("only says that something was written", () => {
    guardConsole(target);
    guardConsole(target);
    for (const name of names.filter((each) => each !== "assert")) {
      written.mockClear();
      target.console[name]!("Ana wrote this", { email: "ana@example.com" });
      expect(written.mock.calls, name).toEqual([itself()]);
      expect(before[name], name).not.toHaveBeenCalled();
    }
  });

  it("says which library, and what kind of private text was there", () => {
    written.mockClear();
    target.console.error!("[Better Auth]: failed for ana@example.com", new TypeError("Ana"));
    expect(written.mock.calls).toEqual([itself({ library: "Better Auth", error: "TypeError" }), left("the text", "email", "log.console.by_itself")]);
  });

  it("writes nothing for an assert that's true", () => {
    written.mockClear();
    target.console.assert!(true, "Ana");
    expect(written).not.toHaveBeenCalled();
    target.console.assert!(false, "Ana");
    expect(written).toHaveBeenCalledTimes(1);
  });

  it("does the same for an error in a timer", () => {
    written.mockClear();
    const work = vi.fn((name: string) => { throw new Error(`${name} wrote this`); });
    target.setTimeout(work, 5, "Ana");
    const [[run, ms, name]] = later.mock.calls as [[(name: string) => void, number, string]];
    expect(ms).toBe(5);
    expect(() => run(name)).not.toThrow();
    expect(work).toHaveBeenCalledWith("Ana");
    expect(written.mock.calls).toEqual([line("app.error.uncaught", { error: "Error", stack: "" })]);
  });

  it("does the same for reportError and for what nobody waited for, and keeps Cloudflare from writing it", () => {
    written.mockClear();
    const preventDefault = vi.fn();
    target.reportError(new Error("Ana wrote this"));
    events.get("unhandledrejection")!({ reason: new Error("Ana wrote this"), preventDefault });
    events.get("error")!({ error: new Error("Ana wrote this"), preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(2);
    expect(written.mock.calls).toEqual(Array(3).fill(line("app.error.uncaught", { error: "Error", stack: "" })));
  });
});
