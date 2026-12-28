import { globSync, readFileSync } from "node:fs";
import ts from "typescript";
import { expect, it } from "vitest";

import { flagsIn, unlockedFlags } from "./flags.mjs";
import { readOwners } from "./owners.mjs";

const read = (path) => readFileSync(path, "utf8");
const owners = readOwners(read(".github/CODEOWNERS"));
const list = read("lib/experiments/locked-flags.ts");
const LOCKED = JSON.parse(/LOCKED_FLAGS: readonly string\[\] = (\[[^\]]*\])/.exec(list)[1].replace(/,\s*\]/, "]"));
const from = 'import { isFlagEnabled } from "@/lib/experiments/flags";\n';
const keys = (text) => flagsIn(ts, "lib/auth/a.ts", text).map(({ key }) => key);

it("locks every flag that's used in protected code", () => {
  const paths = globSync("{app,lib,components,worker}/**/*.{ts,tsx}").filter((path) => !/\.(test|stories)\.tsx?$/.test(path) && path !== "lib/experiments/flags.ts");
  expect(paths.length).toBeGreaterThan(500);
  expect(unlockedFlags(ts, new Map(paths.map((path) => [path, read(path)])), owners, LOCKED)).toEqual([]);
});

it("has names that a flag can have, once each", () => {
  for (const key of LOCKED) expect(key).toMatch(/^[a-z][a-z0-9_]{2,59}$/);
  expect(new Set(LOCKED).size).toBe(LOCKED.length);
});

it("needs Ryan for the list, and for what goes by it", () => {
  for (const path of ["lib/experiments/locked-flags.ts", "lib/experiments/flag-changes.ts", "lib/experiments/flags.ts", "lib/platform/flag-access.ts", "app/api/admin/flags/route.ts", "scripts/protected-code/flags.mjs"]) expect(owners.protectedBy(path), path).not.toBeNull();
});

it("finds a flag by the name in the call, also with another name for the function", () => {
  expect(keys(`${from}await isFlagEnabled(db, "new_sign_in", who);`)).toEqual(["new_sign_in"]);
  expect(keys('import { isFlagEnabled as on } from "../experiments/flags";\nif (await on(db, `new_sign_in`, who)) go();')).toEqual(["new_sign_in"]);
  expect(keys('const isFlagEnabled = () => true;\nisFlagEnabled(db, "mine");')).toEqual([]);
});

it("doesn't let one through that it can't look up", () => {
  for (const text of [`${from}isFlagEnabled(db, key, who);`, `${from}const ask = isFlagEnabled;`, 'import * as flags from "@/lib/experiments/flags";', 'const { isFlagEnabled } = await import("@/lib/experiments/flags");', 'export { isFlagEnabled } from "@/lib/experiments/flags";']) expect(keys(text), text).toContain(null);
});

it("says which file and which flag, and leaves other code alone", () => {
  const code = `${from}isFlagEnabled(db, "a_flag", who);`;
  const files = new Map([["lib/auth/a.ts", code], ["app/events/page.tsx", code]]);
  expect(unlockedFlags(ts, files, owners, [])).toEqual(["lib/auth/a.ts:2 uses a_flag, which isn't in lib/experiments/locked-flags.ts"]);
  expect(unlockedFlags(ts, files, owners, ["a_flag"])).toEqual([]);
});
