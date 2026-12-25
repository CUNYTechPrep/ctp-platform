import { describe, expect, it } from "vitest";

import { checkInvitationTarget } from "./policy";

describe("checkInvitationTarget", () => {
  it.each([
    ["FELLOW", { email: "a@example.com", githubLogin: "gh-a" }],
    ["STAFF", { email: null, githubLogin: "gh-a" }],
    ["MENTOR", { email: "a@example.com", githubLogin: null }],
    ["MENTOR", { email: null, githubLogin: "gh-a" }],
    ["ALUMNI", { email: "a@example.com", githubLogin: "gh-a" }],
    ["EPL_PARTNER", { email: "a@example.com", githubLogin: null }],
  ] as const)("%s with %j has no errors and no warnings", (role, target) => {
    expect(checkInvitationTarget({ role, ...target })).toEqual({ errors: [], warnings: [] });
  });

  it("blocks an invitation with neither email nor GitHub login", () => {
    const result = checkInvitationTarget({ role: "FELLOW", email: null, githubLogin: null });
    expect(result.errors).toHaveLength(1);
  });

  it("blocks a magic-link-only role that has only a GitHub login", () => {
    const result = checkInvitationTarget({ role: "EPL_PARTNER", email: null, githubLogin: "gh-a" });
    expect(result.errors.join(" ")).toMatch(/email link/);
  });

  it("warns when a GitHub-only role is invited by email only", () => {
    const result = checkInvitationTarget({ role: "FELLOW", email: "a@example.com", githubLogin: null });
    expect(result.errors).toEqual([]);
    expect(result.warnings.join(" ")).toMatch(/verified GitHub email/);
  });

  it("warns when a magic-link-only role has a GitHub login that will not be used", () => {
    const result = checkInvitationTarget({ role: "EPL_PARTNER", email: "a@example.com", githubLogin: "gh-a" });
    expect(result.errors).toEqual([]);
    expect(result.warnings.join(" ")).toMatch(/will not be used/);
  });
});
