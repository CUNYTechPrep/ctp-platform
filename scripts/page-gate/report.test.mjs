import { describe, expect, it } from "vitest";

import { formatReport } from "./report.mjs";

const meta = { elapsedMs: 1, pageRoutes: 1, apiRoutes: 0, worker: "http://127.0.0.1:1" };
const passedPage = { kind: "page", route: "/", name: "home", path: "/", viewer: "signed-out", combo: "desktop-light", ok: true, reasons: [] };

describe("formatReport", () => {
  it("says PASSED when every check passed", () => {
    expect(formatReport([passedPage], meta)).toMatch(/PAGE GATE PASSED\.$/);
  });

  it("says FAILED, and names the cleanup, when only the test-session cleanup failed", () => {
    const cleanup = { kind: "cleanup", ok: false, reasons: ["1 of 4 gate test session row(s) could not be deleted (database error: 57P01)."] };
    const text = formatReport([passedPage, cleanup], meta);
    expect(text).not.toContain("PASSED");
    expect(text).toContain("PAGE GATE FAILED: the gate could not delete its test sessions");
    expect(text).toContain("gate test sessions (cleanup)");
    expect(text).toContain("1 of 4 gate test session row(s) could not be deleted");
  });

  it("says how many people didn't get a page that a whole class opened", () => {
    const crowd = { kind: "crowd", route: "/x", path: "/x", viewer: "fellow", size: 45, ok: false, reasons: ["9 of 45 people got HTTP 500 instead of the page"] };
    const text = formatReport([passedPage, crowd], meta);
    expect(text).toContain("FAIL /x opened by 45 people at once");
    expect(text).toContain("9 of 45 people got HTTP 500 instead of the page");
    expect(text).toContain("PAGE GATE FAILED: 1 failing check(s)");
  });
});
