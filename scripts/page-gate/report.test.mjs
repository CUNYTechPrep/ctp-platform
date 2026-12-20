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
});
