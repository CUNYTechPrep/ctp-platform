import { afterEach, describe, expect, it, vi } from "vitest";

import { onRequestError } from "../../instrumentation";
import { errorCode, errorKind, guardConsole, logError, routeName, rowId } from "./log";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const spy = () => vi.spyOn(console, "error").mockImplementation(() => {});
const ID = "cmb1x2y3z0000abcdefgh1234";

describe("logError", () => {
  it("writes a fixed text with numbers, ids and fixed words", () => {
    const log = spy();
    logError("router: no answer", { status: 502, auditEntry: rowId(ID), auditEntries: [rowId(ID)!], reason: "too late", method: undefined });
    expect(log.mock.calls).toEqual([[{ message: "router: no answer", status: 502, auditEntry: ID, auditEntries: [ID], reason: "too late" }]]);
  });

  it("writes an error without its text, with the fields beside it", () => {
    const log = spy();
    logError("saving", { status: 1 }, new RangeError("Ana wrote this"));
    expect(log.mock.calls).toHaveLength(1);
    expect(log.mock.calls[0]).toEqual([expect.objectContaining({ name: "RangeError", message: "saving: its text is left out" }), { status: 1 }]);
  });

  // `pnpm typecheck` is the test here: each line has to be an error.
  it("doesn't compile with a text that could be someone's", () => {
    spy();
    const typed: string = "hello";
    // @ts-expect-error a text from somewhere else
    logError(typed);
    // @ts-expect-error a text with something filled in
    logError(`not saved: ${typed}`);
    // @ts-expect-error a field with a text from somewhere else
    logError("not saved", { reason: typed });
    // @ts-expect-error the same with something filled in
    logError("not saved", { reason: `because ${typed}` });
    // @ts-expect-error a field that isn't on the list
    logError("not saved", { email: "x" });
    // @ts-expect-error an object
    logError("not saved", { reason: { typed } });
  });

  it("leaves out what comes through all the same, and says where, which field and what kind", () => {
    const log = spy();
    logError("not saved", { status: 1, reason: "ana@example.com" as never, "ana@example.com": 1, action: { a: 1 } as never } as never, new Error("Key (email)=(ana@example.com)"));
    const left = { message: "log: something private was left out", where: "not saved" };
    expect(log.mock.calls).toEqual([
      [{ ...left, field: "reason", looks: "email" }],
      [{ ...left, field: "not on the list", looks: "a field we don't have" }],
      [{ ...left, field: "action", looks: "long text" }],
      [expect.any(Error), { status: 1 }],
      [{ ...left, field: "the text of the error", looks: "email" }],
    ]);
    logError("no ana@example.com" as never);
    expect(JSON.stringify(log.mock.calls)).not.toContain("ana@");
  });

  it("only lets through what has the shape of an id, a kind, a code or a page of ours", () => {
    expect([rowId(ID), rowId("ana@example.com"), rowId(null)]).toEqual([ID, null, null]);
    expect([errorKind(new TypeError("x")), errorKind("x"), errorKind(Object.assign(new Error("x"), { name: "Ana Ruiz" }))]).toEqual(["TypeError", null, null]);
    expect([errorCode({ code: "E_DAILY_LIMIT" }), errorCode({ code: "ana" }), errorCode(null)]).toEqual(["E_DAILY_LIMIT", null, null]);
    expect([routeName("/people/[id]", ["/people/[id]"]), routeName("/people/ana", ["/people/[id]"])]).toEqual(["/people/[id]", null]);
  });
});

describe("an error that nothing caught", () => {
  const request = { method: "GET", path: "/people/ana?q=ana", headers: { cookie: "session=1" } };
  const deployed = () => vi.stubGlobal("__APP_ROUTES__", { pages: ["/people/[id]"], handlers: [] });

  it("is logged with the page's pattern, and not with the address or the headers", () => {
    deployed();
    vi.stubEnv("VINEXT_QUIET", "1");
    const log = spy();
    onRequestError(new Error("ana"), request, { routePath: "/people/[id]", routeType: "render" });
    onRequestError(new Error("ana"), request, { routePath: "/people/ana", routeType: "ana" });
    expect(log.mock.calls.map(([, fields]) => fields)).toEqual([{ route: "/people/[id]", method: "GET", routeType: "render" }, { route: null, method: "GET" }]);
    expect((log.mock.calls[0]![0] as Error).message).toBe("an error that nothing caught: its text is left out");
  });

  it("is left to vinext on your own computer", () => {
    vi.stubEnv("VINEXT_QUIET", "");
    const log = spy();
    onRequestError(new Error("boom"), request, {});
    expect(log).not.toHaveBeenCalled();
  });
});

// Last, because it stays on for the rest of the file.
it("says that a library wrote something and from where, and not what", () => {
  const target = { error: vi.fn(), warn: vi.fn() };
  const { error } = target;
  guardConsole(target);
  guardConsole(target);
  target.error("[Better Auth]: failed for ana@example.com", new TypeError("Ana"), { email: "ana@example.com" });
  target.warn("something else");
  expect(error.mock.calls).toEqual([
    [expect.objectContaining({ name: "TypeError", message: "a library wrote to the log: its text is left out" }), { library: "Better Auth" }],
    [{ message: "log: something private was left out", where: "a library wrote to the log", field: "its text", looks: "email" }],
    [expect.any(Error), { library: "unknown" }],
  ]);
  expect((error.mock.calls[2]![0] as Error).stack).toMatch(/log\.test/);
});
