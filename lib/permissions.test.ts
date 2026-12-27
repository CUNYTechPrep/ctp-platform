import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { ALL_PERMISSIONS, can, PERMISSIONS } from "./permissions";
import { ROLES } from "./roles";

const read = (path: string) => readFileSync(path, "utf8");
const NAMES = new Set<string>(ALL_PERMISSIONS);

describe("can", () => {
  it("gives staff all of them, and every other role none", () => {
    for (const permission of ALL_PERMISSIONS) {
      expect(ROLES.filter((role) => can({ roles: [role] }, permission)), permission).toEqual(["STAFF"]);
      expect(can({ roles: ["FELLOW", "STAFF"] }, permission)).toBe(true);
      expect(can({ roles: [] }, permission)).toBe(false);
      expect(can(null, permission)).toBe(false);
    }
  });
});

describe("every admin page and route asks for a permission", () => {
  /** Homework is for the instructors of a cohort (lib/homework/access.ts), and problems come in with a token of their own. */
  const OTHER_CHECK: Record<string, RegExp> = {
    "app/admin/homework/page.tsx": /cohortsToPublish\(viewer\);\s+if \(cohorts\.length === 0\) notFound\(\)/,
    "app/admin/homework/[id]/page.tsx": /withHomeworkReader\([\s\S]*loadVersionPreview\(db, viewer, id/,
    "app/api/admin/homework/import/route.ts": /timingSafeEqual\(digest\(given\), digest\(token\)\)\) return errorResponse\(401/,
    "app/api/admin/homework/versions/[id]/publish/route.ts": /!canPublish\(viewer, version\.item\.cohortId\)\) return/,
  };

  const pages = globSync("app/admin/**/page.tsx").sort();
  const routes = globSync("app/api/admin/**/route.ts").sort();

  it("finds them", () => {
    expect(pages.length).toBeGreaterThan(6);
    expect(routes.length).toBeGreaterThan(12);
  });

  it.each(pages)("%s", (path) => {
    const other = OTHER_CHECK[path];
    if (other) return expect(read(path)).toMatch(other);
    const asked = /await requirePermission\([^\n]*, "([\w.]+)"\)/.exec(read(path))?.[1];
    expect(NAMES, path).toContain(asked);
  });

  it.each(routes)("%s", (path) => {
    const code = read(path);
    const other = OTHER_CHECK[path];
    if (other) return expect(code).toMatch(other);
    // One check for each method, because each can be asked for on its own.
    const methods = code.match(/export (async )?(function|const) (GET|POST|PUT|PATCH|DELETE)\b/g) ?? [];
    const checks = [...code.matchAll(/withPermission\(request, "([\w.]+)"|!can\(session\.user, "([\w.]+)"\)/g)].map((match) => match[1] ?? match[2]);
    expect(methods.length, path).toBeGreaterThan(0);
    expect(checks.length, path).toBe(methods.length);
    for (const name of checks) expect(NAMES, path).toContain(name);
  });
});

it("is the only place that says what the Staff role may do", () => {
  // Here it's about the role itself: giving it, showing it, or who can have a key.
  const ABOUT_THE_ROLE = ["app/admin/invitations/add-role.tsx", "app/admin/invitations/import-form.tsx", "app/admin/people/change-roles.tsx", "app/admin/people/remove-account.tsx", "lib/admin/role-change.ts", "lib/ai/router-keys.ts"];
  const found = globSync(["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}"]).filter((path) => !/\.test\.|^lib\/dev-data\//.test(path) && /includes\("STAFF"\)|requireRole\([^)]*"STAFF"|[!=]== "STAFF"/.test(read(path)));
  expect(found.filter((path) => !ABOUT_THE_ROLE.includes(path))).toEqual([]);
});

it("has every permission in the docs", () => {
  const docs = read("docs/permissions.md");
  for (const [name, words] of Object.entries(PERMISSIONS)) expect(docs).toContain(`| \`${name}\` | ${words} |`);
});
