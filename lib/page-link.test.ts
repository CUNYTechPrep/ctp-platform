import { globSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { PAGES_TO_LINK, pageLink } from "./page-link";

const ORIGIN = "https://platform.example";
const ID = `c${"a1".repeat(12)}`;

describe("the link in a Slack post or an email", () => {
  it.each(["/", "/me", "/docs/token-use", "/homework/week/3", "/homework/week/12/two-sum", `/admin/homework/${ID}`, `/teaching/team-notes/${ID}`, "/admin/cohorts/c12"])("can be %s", (path) => {
    expect(pageLink(path, ORIGIN)).toBe(`${ORIGIN}${path}`);
  });

  it.each<unknown>([
    "", "me", "//example.org", "/\\example.org", "https://example.org", "/me/", "/me//", "/me?next=/x", "/me#x", "/me/../api/me", "/%6de", "/docs/%2e%2e", "/me\n", "/ME",
    "/api/me", "/sign-in", "/sign-in/confirm", "/invite/abc", `/people/${ID}`, "/nowhere",
    "/docs/example.org", "/docs/ana@example.org", "/docs/hello there", "/docs/abc123def456ghi789jkl012", "/homework/week/x", "/homework/week/123", "/admin/homework/two-sum", "/teaching/team-notes/night-owls",
    null, 5, { toString: () => "/me" },
  ])("can't be %j", (path) => {
    expect(pageLink(path, ORIGIN)).toBe(null);
  });

  it("only goes to pages that are there, and to none with a token", () => {
    const there = new Set(globSync("app/**/page.tsx").map((file) => file.replace(/^app|\/page\.tsx$/g, "").replace("/[[...slug]]", "/[slug]") || "/"));
    there.add("/docs");
    expect(PAGES_TO_LINK.filter((page) => !there.has(page))).toEqual([]);
    expect(PAGES_TO_LINK.filter((page) => /token|invite|sign-in|api|people\/\[/.test(page) && !page.startsWith("/admin/tokens"))).toEqual([]);
  });
});
