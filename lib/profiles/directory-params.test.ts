import { describe, expect, it } from "vitest";

import { directoryHref, DIRECTORY_QUERY_MAX, parseDirectoryParams } from "./directory-params";

describe("parseDirectoryParams", () => {
  it("returns defaults for no parameters", () => {
    expect(parseDirectoryParams({})).toEqual({ q: "", role: undefined, cohort: undefined, page: 1 });
  });

  it("keeps a valid role, cohort, query and page", () => {
    expect(parseDirectoryParams({ q: "  Maya ", role: "FELLOW", cohort: "spring-2027", page: "3" })).toEqual({
      q: "Maya",
      role: "FELLOW",
      cohort: "spring-2027",
      page: 3,
    });
  });

  it("drops an unknown role instead of erroring", () => {
    expect(parseDirectoryParams({ role: "ADMIN" }).role).toBeUndefined();
    expect(parseDirectoryParams({ role: ["STAFF", "GUEST"] }).role).toBe("STAFF");
  });

  it("drops a cohort that is not a slug", () => {
    expect(parseDirectoryParams({ cohort: "Spring 2027; drop" }).cohort).toBeUndefined();
  });

  it.each(["0", "-4", "abc", "1.5", "2.5", "3junk", "1e3", "", "99999"])("treats page %s as page 1", (page) => {
    expect(parseDirectoryParams({ page }).page).toBe(1);
  });

  it("truncates a long query", () => {
    expect(parseDirectoryParams({ q: "x".repeat(500) }).q).toHaveLength(DIRECTORY_QUERY_MAX);
  });
});

describe("directoryHref", () => {
  it("keeps filters and omits page 1", () => {
    const params = { q: "maya", role: "FELLOW" as const, cohort: "spring-2027", page: 1 };
    expect(directoryHref(params, 1)).toBe("/directory?q=maya&role=FELLOW&cohort=spring-2027");
    expect(directoryHref(params, 2)).toBe("/directory?q=maya&role=FELLOW&cohort=spring-2027&page=2");
  });

  it("returns the bare path with no filters", () => {
    expect(directoryHref({ q: "", page: 1 }, 1)).toBe("/directory");
  });
});
