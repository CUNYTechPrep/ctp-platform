import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { COHORT_PEOPLE, INVITE_PERMISSIONS, KEY_PERMISSIONS, PEOPLE_PERMISSIONS, TRACK_FELLOWS, TRACK_PEOPLE } from "./admin/scope";
import { ALL_PERMISSIONS, can, EVERY_STAFF_ACCESS, PERMISSIONS } from "./permissions";
import { ROLES } from "./roles";

const read = (path: string) => readFileSync(path, "utf8");
const NAMES = new Set<string>(ALL_PERMISSIONS);
/** Any one of these is enough to come in, and then lib/admin/scope.ts decides for whom. */
const LISTS: Record<string, readonly string[]> = { COHORT_PEOPLE, INVITE_PERMISSIONS, PEOPLE_PERMISSIONS, KEY_PERMISSIONS, TRACK_FELLOWS, TRACK_PEOPLE };

describe("can", () => {
  const all = EVERY_STAFF_ACCESS;

  it("gives nothing without the Staff role, whatever else is stored", () => {
    for (const permission of ALL_PERMISSIONS) {
      expect(ROLES.filter((role) => can({ roles: [role], ...all }, permission)), permission).toEqual(["STAFF"]);
      expect(can({ roles: ["FELLOW", "STAFF"], ...all }, permission)).toBe(true);
      expect(can({ roles: [], ...all }, permission)).toBe(false);
      expect(can(null, permission)).toBe(false);
    }
  });
});

describe("every admin page and route asks for a permission", () => {
  /** Homework is for the instructors of a cohort (lib/homework/access.ts), and problems come in with a token of their own. */
  const OTHER_CHECK: Record<string, RegExp> = {
    // Only the way on to /fellows, which asks lib/badges/asking.ts.
    "app/admin/badges/page.tsx": /await requireUser\("\/fellows"\);\s+redirect\(oldAddress\([^;]*\);\s+\}\s*$/,
    "app/admin/badges/[userId]/page.tsx": /await requireUser\(to\);\s+redirect\(oldAddress\([^;]*\);\s+\}\s*$/,
    "app/admin/homework/page.tsx": /semestersToPlan\(db, viewer, now\);\s+if \(semesters\.length === 0\) notFound\(\)/,
    "app/admin/homework/[id]/page.tsx": /withHomeworkReader\([\s\S]*loadVersionPreview\(db, viewer, id/,
    "app/api/admin/homework/import/route.ts": /timingSafeEqual\(digest\(given\), digest\(token\)\)\) return errorResponse\(401/,
    // Fellows too, for every flag that isn't locked.
    "app/api/admin/flags/route.ts": /PUT[\s\S]*withFlagChanger\(request, [\s\S]*changeFlag\(db, by, /,
    "app/api/admin/flags/tests/route.ts": /POST[\s\S]*withFlagChanger\(request, [\s\S]*startTest\(db, by, [\s\S]*PUT[\s\S]*withFlagChanger\(request, [\s\S]*stopTest\(db, by, /,
    // The staff of a track, and its instructors for what they teach now.
    "app/api/admin/badges/roles/route.ts": /withManager\(request, [\s\S]*badgeRefusal\(db, manager, /,
    "app/api/admin/badges/route.ts": /withManager\(request, [\s\S]*badgeRefusal\(db, manager, /,
    "app/api/admin/promotion-notes/route.ts": /withManager\(request, [\s\S]*sendNote\(db, \{ actorId, /,
    "app/api/admin/evidence/route.ts": /withManager\(request, [\s\S]*giveFeedback\(db, \{ actorId, /,
    "app/api/admin/homework-excuses/route.ts": /withManager\(request, [\s\S]*excuseOldWork\(db, \{ actorId, /,
    "app/api/admin/teams/route.ts": /withManager\(request, [\s\S]*saveTeam\(/,
    "app/api/admin/teams/draft/route.ts": /withManager\(request, [\s\S]*saveTeams\(db, \{ actorId, /,
    "app/api/admin/teams/sizes/route.ts": /withManager\(request, [\s\S]*saveSizes\(db, \{ actorId, /,
    "app/api/admin/teams/members/route.ts": /withManager\(request, [\s\S]*setTeamMember\(/,
    "app/api/admin/homework/dates/route.ts": /setDates\(db, viewer, parsed\.data\)/,
    "app/api/admin/homework/resync/route.ts": /resync\(db, viewer, parsed\.data\.semesterId, settings\)/,
    "app/api/admin/homework/quizzes/[id]/close/route.ts": /!canPublish\(viewer, item\)\) return/,
    "app/api/admin/homework/versions/[id]/publish/route.ts": /!canPublish\(viewer, version\.item\)\) return/,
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
    const asked = /await requirePermission\([^\n]*, (?:"([\w.]+)"|(LISTS))\)/.source.replace("LISTS", Object.keys(LISTS).join("|"));
    const [, one, list] = new RegExp(asked).exec(read(path)) ?? [];
    expect(one ? [one] : LISTS[list ?? ""], path).toBeDefined();
    if (one) expect(NAMES, path).toContain(one);
  });

  it.each(routes)("%s", (path) => {
    const code = read(path);
    const other = OTHER_CHECK[path];
    if (other) return expect(code).toMatch(other);
    // One check for each method, because each can be asked for on its own.
    const methods = code.match(/export (async )?(function|const) (GET|POST|PUT|PATCH|DELETE)\b/g) ?? [];
    const checks = [...code.matchAll(/withPermission\(request, (?:"([\w.]+)"|([A-Z_]+))|!canAny\(session\.user, ([A-Z_]+)\)/g)].map(([, one, ...list]) => one ?? LISTS[list.find(Boolean) ?? ""]?.join());
    expect(methods.length, path).toBeGreaterThan(0);
    expect(checks.length, path).toBe(methods.length);
    for (const names of checks) for (const name of (names ?? "none").split(",")) expect(NAMES, path).toContain(name);
  });
});

it("is the only place that says what the Staff role may do", () => {
  // Here it's about the role itself: giving it, showing it, a place in a cohort as staff, or who can have a key.
  // The kind of a model backend's owner has the same word, and says nothing about what someone may do.
  const ABOUT_THE_ROLE = ["lib/permissions.ts", "lib/admin/roles.ts", "lib/admin/scope.ts", "lib/ai/model-grants.ts", "lib/admin/staff-service.ts", "lib/admin/take-off-staff.ts", "lib/admin/restore-admin.ts", "app/admin/people/people-view.tsx", "app/admin/invitations/add-role.tsx", "app/admin/invitations/extras-fields.tsx", "app/admin/invitations/invitations-table.tsx", "lib/auth/hooks.ts", "app/admin/invitations/import-form.tsx", "app/admin/people/change-roles.tsx", "app/admin/people/remove-account.tsx", "lib/admin/role-change.ts", "lib/cohorts/service.ts", "lib/ai/router-keys.ts", "lib/ai/own-keys.ts"];
  const found = globSync(["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}"]).filter((path) => !/\.test\.|^lib\/dev-data\//.test(path) && /includes\("STAFF"\)|requireRole\([^)]*"STAFF"|(?<!\bkind )[!=]== "STAFF"/.test(read(path)));
  expect(found.filter((path) => !ABOUT_THE_ROLE.includes(path))).toEqual([]);
});

it("has every permission in the docs", () => {
  const docs = read("docs/permissions.md");
  for (const [name, words] of Object.entries(PERMISSIONS)) expect(docs).toContain(`| \`${name}\` | ${words} |`);
});
