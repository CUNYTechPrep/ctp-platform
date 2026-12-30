import { globSync, readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { patternFor, readOwners } from "./owners.mjs";
import { load } from "./program.mjs";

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
    ["AGENTS.md", "lib/events/AGENTS.md", true],
    [".opencode/", ".opencode/plugins/a.ts", true],
    [".opencode/", "lib/events/.opencode/opencode.json", true],
    ["opencode.json*", "lib/events/opencode.jsonc", true],
    ["opencode.json*", "docs/opencode.md", false],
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

  it.each(["lib/permissions.ts", "lib/ai/classroom-router.ts", "lib/env.ts", "lib/email.ts", "lib/email/send.ts", "lib/slack.ts", "lib/slack/bot.ts", "lib/dev-sent.ts", "lib/page-link.ts", "app/api/slack/route.ts", "lib/auth/config.ts", "lib/teaching.ts", "lib/semesters.ts", "app/teaching/badges/page.tsx", ".env.example", "lib/billing/cloudflare.ts", "lib/homework/access.ts", "lib/people/private-page.ts", "app/admin/page.tsx", "app/api/admin/router-keys/route.ts", "prisma/schema.prisma", ".github/CODEOWNERS", ".github/workflows/protected-code.yml", "scripts/protected-code/compare.mjs", "package.json", "pnpm-lock.yaml", "wrangler.jsonc", "proxy.ts", "worker/index.ts", "policy/wrangler.rego", "CLAUDE.md", "AGENTS.md", "opencode.json", ...["", "lib/events/", "docs/", "examples/homework/"].flatMap((folder) => ["CLAUDE.md", "CLAUDE.local.md", "AGENTS.md", "opencode.json", "opencode.jsonc", ".opencode/opencode.json", ".opencode/plugins/a.ts", ".agents/skills/a/SKILL.md", ".claude/settings.json"].map((path) => folder + path))])("protects %s", (path) => {
    expect(owners.protectedBy(path)?.owners.length).toBeGreaterThan(0);
  });
  it("leaves the README and a team's own module to everyone", () => {
    expect(owners.ownersOf("README.md")).toEqual([]);
    expect(owners.ownersOf("lib/events/record.ts")).toEqual([]);
  });


  it("knows what teams share: the shared part and the protected one", () => {
    expect(["lib/roles.ts", "lib/auth/session.ts", "prisma/schema.prisma"].map(owners.isShared)).toEqual([true, true, true]);
    expect(["README.md", "lib/events/record.ts"].map(owners.isShared)).toEqual([false, false]);
    expect(readOwners("/components/ui/ @one\n# --- Protected ---\n/lib/a/ @two\n").isShared("components/ui/button.tsx")).toBe(true);
  });

  // It reads all of our code, which takes seconds.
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
  }, 30_000);
  it("only names methods that are still there", () => {
    const gone = owners.rules.flatMap(({ path, methods }) => [...methods].filter((name) => !globSync(path.slice(1)).some((file) => new RegExp(`\\b${name}\\(\\w+: `).test(read(file)))));
    expect(gone).toEqual([]);
  });

  it("only has paths that are there", () => {
    // These wait for files that need Ryan from the first one: some change the build or what a coding agent does, and the others send email or Slack messages.
    const future = ["/.vscode/", "CLAUDE.local.md", ".opencode/", ".agents/", ".claude/", "/lib/slack.*", "/app/api/slack/"];
    expect(owners.rules.map(({ path }) => path).filter((path) => !future.includes(path) && globSync(path.startsWith("/") || !path.includes("*") ? path.replace(/^\//, "").replace(/\/$/, "") : `{prisma/**/,}${path}`).length === 0)).toEqual([]);
  });
});
