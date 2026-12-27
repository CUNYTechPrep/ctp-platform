import { globSync, readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { patternFor, readOwners } from "./owners.mjs";
import { load } from "./program.mjs";
import { readTables } from "./tables.mjs";

const read = (path) => readFileSync(path, "utf8");
const owners = readOwners(read(".github/CODEOWNERS"));

describe("patternFor", () => {
  it.each([
    ["/lib/auth/", "lib/auth/session.ts", true],
    ["/lib/auth/", "lib/auth-other/session.ts", false],
    ["/lib/auth/", "app/lib/auth/session.ts", false],
    ["/lib/db.*", "lib/db.js", true],
    ["/lib/db.*", "lib/dbx.ts", false],
    ["/*", "vite.config.ts", true],
    ["/*", ".npmrc", true],
    ["/*", "app/page.tsx", false],
    ["CLAUDE.md", "lib/events/CLAUDE.md", true],
    ["/app/(events)/[id]/", "app/(events)/[id]/page.tsx", true],
  ])("%s and %s: %s", (pattern, path, matches) => expect(patternFor(pattern).test(path)).toBe(matches));
});

describe("CODEOWNERS", () => {
  it("lets the last line that matches decide", () => {
    const { ownersOf, protectedBy } = readOwners("/lib/ @one\n# --- Protected ---\n/lib/a/ @two\n#   open: x y\n/lib/a/free/\n");
    expect(ownersOf("lib/b.ts")).toEqual(["one"]);
    expect(protectedBy("lib/b.ts")).toBe(null);
    expect(protectedBy("lib/a/c.ts").open).toEqual(new Set(["x", "y"]));
    expect(ownersOf("lib/a/free/c.ts")).toEqual([]);
    expect(protectedBy("lib/a/free/c.ts")).toBe(null);
  });

  it.each(["lib/permissions.ts", "lib/ai/classroom-router.ts", "lib/env.ts", "lib/email.ts", "lib/billing/cloudflare.ts", "lib/homework/access.ts", "lib/people/private-page.ts", "app/admin/page.tsx", "app/api/admin/router-keys/route.ts", "prisma/schema.prisma", ".github/CODEOWNERS", ".github/workflows/protected-code.yml", "scripts/protected-code/compare.mjs", "package.json", "pnpm-lock.yaml", "wrangler.jsonc", "proxy.ts", "worker/index.ts", "CLAUDE.md"])("protects %s", (path) => {
    expect(owners.protectedBy(path)?.owners.length).toBeGreaterThan(0);
  });
  it("leaves the README and a team's own module to everyone", () => {
    expect(owners.ownersOf("README.md")).toEqual([]);
    expect(owners.ownersOf("lib/events/record.ts")).toEqual([]);
  });

  it("says for every table who may use it", () => {
    // A new table starts in "private". Move it once others need it.
    expect([...owners.tables.keys()].sort()).toEqual([...readTables(read("prisma/schema.prisma")).keys()].sort());
  });

  it("only names what's still there", () => {
    const paths = globSync("{app,components,lib,worker}/**/*.{ts,tsx}").filter((path) => !path.includes(".test."));
    const { program, checker } = load(ts, new Map(paths.map((path) => [path, read(path)])));
    const gone = owners.rules.flatMap((rule) => {
      const names = [...rule.open, ...rule.checks, ...rule.rules].filter((name) => name !== "*");
      if (names.length === 0) return [];
      const there = new Set(paths.filter((path) => owners.protectedBy(path) === rule).flatMap((path) => checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(path)) ?? { exports: new Map() }).map(({ name }) => name)));
      return names.filter((name) => !there.has(name)).map((name) => `${rule.path} ${name}`);
    });
    expect(gone).toEqual([]);
  });

  it("only has paths that are there", () => {
    // These are for files that would change the build if someone added them.
    const future = ["/.vscode/", "/.claude/"];
    expect(owners.rules.map(({ path }) => path).filter((path) => !future.includes(path) && globSync(path.replace(/^\//, "").replace(/\/$/, "")).length === 0)).toEqual([]);
  });
});
