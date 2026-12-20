import { describe, expect, it } from "vitest";

import { checkInvitationTarget } from "./policy";

describe("checkInvitationTarget", () => {
  it.each([
    ["FELLOW", { email: "a@example.com", githubLogin: "gh-a" }],
    ["STAFF", { email: null, githubLogin: "gh-a" }],
    ["MENTOR", { email: "a@example.com", githubLogin: null }],
    ["MENTOR", { email: null, githubLogin: "gh-a" }],
    ["ALUMNI", { email: "a@example.com", githubLogin: "gh-a" }],
    ["RECRUITER", { email: "a@example.com", githubLogin: null }],
    ["EPL_PARTNER", { email: "a@example.com", githubLogin: null }],
    ["GUEST", { email: "a@example.com", githubLogin: null }],
  ] as const)("%s with %j has no errors and no warnings", (role, target) => {
    expect(checkInvitationTarget({ role, ...target })).toEqual({ errors: [], warnings: [] });
  });

  it("blocks an invitation with neither email nor GitHub login", () => {
    const result = checkInvitationTarget({ role: "FELLOW", email: null, githubLogin: null });
    expect(result.errors).toHaveLength(1);
  });

  it("blocks a magic-link-only role that has only a GitHub login", () => {
    for (const role of ["RECRUITER", "EPL_PARTNER", "GUEST"] as const) {
      const result = checkInvitationTarget({ role, email: null, githubLogin: "gh-a" });
      expect(result.errors.join(" "), role).toMatch(/email link/);
    }
  });

  it("warns when a GitHub-only role is invited by email only", () => {
    const result = checkInvitationTarget({ role: "FELLOW", email: "a@example.com", githubLogin: null });
    expect(result.errors).toEqual([]);
    expect(result.warnings.join(" ")).toMatch(/verified GitHub email/);
  });

  it("warns when a magic-link-only role has a GitHub login that will not be used", () => {
    const result = checkInvitationTarget({ role: "RECRUITER", email: "a@example.com", githubLogin: "gh-a" });
    expect(result.errors).toEqual([]);
    expect(result.warnings.join(" ")).toMatch(/will not be used/);
  });
});
