import { mkdirSync, mkdtempSync, rmSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { newestSourceTime } from "./freshness.mjs";

// A fixed build time, well after the files' mtimes (set to 2001) and before now.
const BUILT_AT = 1_000_000_000_000;
const OLD = new Date(BUILT_AT - 60_000);

describe("newestSourceTime", () => {
  let root;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "ctp-freshness-"));
    for (const dir of ["content/docs", "docs", "app/people", "lib", "components", "worker", "public"]) mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, "app/people/page.tsx"), "a");
    writeFileSync(join(root, "app/people/old.tsx"), "b");
    writeFileSync(join(root, "lib/util.ts"), "c");
    writeFileSync(join(root, "components/card.tsx"), "d");
    writeFileSync(join(root, "proxy.ts"), "e");
    writeFileSync(join(root, "content/docs/index.mdx"), "f");
    // Set every source time, directories last, so the setup itself does not count.
    for (const path of ["app/people/page.tsx", "app/people/old.tsx", "lib/util.ts", "components/card.tsx", "proxy.ts", "content/docs/index.mdx", "content/docs", "content", "docs", "app/people", "app", "lib", "components", "worker", "public"]) {
      utimesSync(join(root, path), OLD, OLD);
    }
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("is not newer than the build when nothing changed since", () => {
    expect(newestSourceTime(root)).toBeLessThanOrEqual(BUILT_AT);
  });

  it("sees an edit to a file", () => {
    const now = new Date();
    utimesSync(join(root, "lib/util.ts"), now, now);
    expect(newestSourceTime(root)).toBeGreaterThan(BUILT_AT);
  });

  it("sees an edit to a help page", () => {
    const now = new Date();
    utimesSync(join(root, "content/docs/index.mdx"), now, now);
    expect(newestSourceTime(root)).toBeGreaterThan(BUILT_AT);
  });

  it("sees a file deleted after the build (its directory changed)", () => {
    unlinkSync(join(root, "app/people/old.tsx"));
    expect(newestSourceTime(root)).toBeGreaterThan(BUILT_AT);
  });

  it("sees a new file added after the build", () => {
    writeFileSync(join(root, "components/new.tsx"), "f");
    expect(newestSourceTime(root)).toBeGreaterThan(BUILT_AT);
  });

  it("ignores node_modules and dot directories", () => {
    mkdirSync(join(root, "lib/node_modules/pkg"), { recursive: true });
    mkdirSync(join(root, "lib/.cache"), { recursive: true });
    for (const path of ["lib/node_modules/pkg", "lib/node_modules", "lib/.cache", "lib"]) utimesSync(join(root, path), OLD, OLD);
    expect(newestSourceTime(root)).toBeLessThanOrEqual(BUILT_AT);
  });
});
