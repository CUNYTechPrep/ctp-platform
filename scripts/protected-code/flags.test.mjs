import { globSync, readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

import { FLAGS as LISTED } from "../../lib/experiments/flag-list";
import { LOCKED_FLAGS } from "../../lib/experiments/locked-flags";
import { FLAG_FILES, flagProblems, LOADS_BY_ADDRESS } from "./flags.mjs";
import { readOwners } from "./owners.mjs";
import { codeOfMdx } from "./program.mjs";

const read = (path) => readFileSync(path, "utf8");
const owners = readOwners(read(".github/CODEOWNERS"));
const list = read("lib/experiments/locked-flags.ts");
const LOCKED = JSON.parse(/LOCKED_FLAGS: readonly string\[\] = (\[[^\]]*\])/.exec(list)[1].replace(/,\s*\]/, "]"));
/** They don't run on the site. Any other folder counts, also one that's new. */
const ELSEWHERE = new Set(["node_modules", "generated", "dist", "scripts", "stories", "prisma", "docs", "examples", "public"]);

it("locks every flag that protected code goes by, and finds each one", { timeout: 60_000 }, () => {
  const paths = globSync("**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,mdx}", { exclude: (path) => ELSEWHERE.has(path.split("/")[0]) || path.split("/")[0].startsWith(".") }).filter((path) => !/\.(test|stories)\.tsx?$|\.d\.ts$/.test(path));
  for (const path of ["proxy.ts", "instrumentation.ts", "worker/index.ts", "dashboards/profiles.tsx", ...FLAG_FILES, ...LOADS_BY_ADDRESS]) expect(paths).toContain(path);
  expect(paths.length).toBeGreaterThan(600);
  expect(flagProblems(ts, new Map(paths.map((path) => [path, path.endsWith(".mdx") ? codeOfMdx(read(path)) : read(path)])), owners, LOCKED)).toEqual([]);
});

it("has names that a flag can have, once each", () => {
  for (const key of LOCKED) expect(key).toMatch(/^[a-z][a-z0-9_]{2,59}$/);
  expect(new Set(LOCKED).size).toBe(LOCKED.length);
});

it("are all in the list of flags, and the code can't change which ones they are", () => {
  expect(LOCKED_FLAGS).toEqual(LOCKED);
  expect(Object.keys(LISTED)).toEqual(expect.arrayContaining(LOCKED));
  expect(Object.isFrozen(LOCKED_FLAGS)).toBe(true);
});

it("needs Ryan for the list, and for what goes by it", () => {
  for (const path of [...FLAG_FILES, ...LOADS_BY_ADDRESS, "lib/experiments/locked-flags.ts", "lib/experiments/bucket.ts", "lib/platform/flag-access.ts", "app/platform/flags/page.tsx", "app/api/admin/flags/route.ts", "scripts/protected-code/flags.mjs"]) expect(owners.protectedBy(path), path).not.toBeNull();
});

const FLAGS = Object.fromEntries(FLAG_FILES.map((path) => [path, "export {};"]));
const problems = (files, locked = []) => flagProblems(ts, new Map(Object.entries({ ...FLAGS, ...files })), owners, locked);
const ASK = 'import { isFlagEnabled } from "@/lib/experiments/flags";\nexport const x = (db, who) => isFlagEnabled(db, "a_flag", who);';
const NOT_LOCKED = "which isn't in lib/experiments/locked-flags.ts";

describe("what a protected file goes by", () => {
  it("is each flag it asks for, by the name in the call", () => {
    expect(problems({ "lib/auth/a.ts": ASK })).toEqual([`lib/auth/a.ts:2 uses a_flag, ${NOT_LOCKED}`]);
    expect(problems({ "lib/auth/a.ts": ASK }, ["a_flag"])).toEqual([]);
    expect(problems({ "lib/auth/a.ts": 'import { isFlagEnabled as on } from "../experiments/flags";\nif (await on(db, `a_flag`, who)) go();' })).toHaveLength(1);
    expect(problems({ "instrumentation.ts": ASK.replace("@/", "./") })).toHaveLength(1);
  });

  it("isn't what other code asks for, or a function of the same name", () => {
    expect(problems({ "app/events/page.tsx": ASK, "lib/auth/b.ts": 'const isFlagEnabled = () => true;\nisFlagEnabled(db, "mine");' })).toEqual([]);
  });

  it("is also what the files it imports ask for", () => {
    const files = { "lib/events/a.ts": ASK, "lib/events/index.ts": 'export * from "./a";', "lib/auth/b.ts": 'import { x } from "../events";' };
    expect(problems(files)).toEqual([`lib/events/a.ts:2 uses a_flag for lib/auth/b.ts, ${NOT_LOCKED}`]);
    expect(problems(files, ["a_flag"])).toEqual([]);
    expect(problems({ ...files, "lib/auth/b.ts": 'import type { x } from "../events";' })).toEqual([]);
  });

  it("is also what the files it loads with a glob ask for", () => {
    const files = (glob) => ({ "lib/auth/b.ts": `const FILES = import.meta.glob<File>(${glob});`, "dashboards/events.tsx": ASK });
    const found = [`dashboards/events.tsx:2 uses a_flag for lib/auth/b.ts, ${NOT_LOCKED}`];
    for (const glob of ['"/dashboards/*.tsx", { eager: true, import: "default" }', '["/dashboards/*.tsx"]', '"../../dashboards/*.tsx"']) expect(problems(files(glob))).toEqual(found);
    expect(problems(files('"/dashboards/*.tsx"'), ["a_flag"])).toEqual([]);
    expect(problems({ ...files('"/dashboards/*.tsx"'), "dashboards/events.tsx": 'import { x } from "../lib/events/a";', "lib/events/a.ts": ASK })).toHaveLength(1);
  });

  it("is every file, when a glob doesn't say plainly where it starts", () => {
    const whole = ["lib/events/a.ts:1 passes the flag functions on. Import isFlagEnabled by its name where you ask"];
    for (const glob of ['"@/dashboards/*.tsx"', '"**/*.tsx"', '["/docs/*.md", "dashboards/*.tsx"]', '"./*.tsx", { base: "/dashboards" }', '"./*.tsx", { "base": "/dashboards" }', '"./*.tsx", { ["base"]: "/dashboards" }', '"./*.tsx", { base }', '"/dashboards/*.tsx", options', '"/dashboards/*.tsx", { query: "?raw", ...options }']) expect(problems({ "lib/events/a.ts": `import.meta.glob(${glob});` })).toEqual(whole);
  });

  it("is found from a folder with brackets in its name", () => {
    const files = { "lib/auth/b.ts": 'import "@/app/events/[id]/(all)/files";', "app/events/[id]/(all)/files.ts": 'import.meta.glob("./*.tsx");', "app/events/[id]/(all)/a.tsx": ASK };
    expect(problems(files)).toEqual([`app/events/[id]/(all)/a.tsx:2 uses a_flag for lib/auth/b.ts, ${NOT_LOCKED}`]);
  });

  it("isn't what a glob only reads, or doesn't match", () => {
    for (const glob of ['"/dashboards/*.tsx", { query: "?raw", import: "default" }', '"/dashboards/*.md"']) expect(problems({ "lib/auth/b.ts": `import.meta.glob(${glob});`, "dashboards/events.tsx": ASK })).toEqual([]);
  });

  it("is never an experiment", () => {
    const code = 'import { getAssignment } from "@/lib/experiments/assign";';
    expect(problems({ "app/events/page.tsx": code })).toEqual([]);
    expect(problems({ "lib/auth/a.ts": code })).toEqual(["lib/auth/a.ts:1 goes by an experiment. Protected code can only go by a locked flag"]);
  });
});

describe("what would hide a flag, in any file", () => {
  const from = 'import { isFlagEnabled } from "@/lib/experiments/flags";\n';
  it.each([
    ["a name that isn't written out", `${from}isFlagEnabled(db, name, who);`],
    ["a name after a spread", `${from}isFlagEnabled(...args, "a_flag", who);`],
    ["the function, handed on", `${from}export const ask = isFlagEnabled;`],
    ["all of the file", 'import * as flags from "@/lib/experiments/flags";'],
    ["an export of it", 'export { isFlagEnabled } from "@/lib/experiments/flags";'],
    ["an export of everything", 'export * from "../../lib/experiments/flags";'],
    ["import()", 'const { isFlagEnabled } = await import("@/lib/experiments/flags");'],
    ["import() with an address from elsewhere", "await import(address);"],
    ["require()", 'const flags = require("../../lib/experiments/flags");'],
    ["import = require()", 'import flags = require("../../lib/experiments/flags");'],
    ["createRequire", 'import { createRequire as make } from "node:module";'],
    ["a glob", 'import.meta.glob("/lib/**/*.ts");'],
    ["a glob for a type", 'import.meta.glob<File>(["../../lib/experiments/*.ts"], { eager: true });'],
    ["the table", "await db.featureFlag.findUnique({ where });"],
    ["the table, taken out", "const { featureFlag: table } = db;"],
    ["the table, by its name", 'await db["featureFlag"].findMany();'],
    ["the table of tests", "await db.flagTest.findMany();"],
    ["SQL", "await db.$queryRaw`SELECT * FROM feature_flags WHERE key = ${key}`;"],
    ["the page's own reader", 'import { loadFlags } from "@/lib/experiments/flag-overview";'],
  ])("finds %s", (_, code) => {
    expect(problems({ "app/events/page.tsx": code })).toHaveLength(1);
  });

  it("finds it from the same folder, and leaves types and other globs alone", () => {
    expect(problems({ "lib/experiments/index.ts": 'export { isFlagEnabled } from "./flags";' })).toHaveLength(1);
    expect(problems({ "app/events/page.tsx": 'import type { FlagRow } from "@/lib/experiments/flags";\nimport { type FlagStore } from "@/lib/experiments/flags";\nimport.meta.glob("/dashboards/*.tsx");' })).toEqual([]);
  });
});
