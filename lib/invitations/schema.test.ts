import { describe, expect, it } from "vitest";

import { EXPIRY_MAX_DAYS, invitationExpiry, invitationSchema, normalizeEmailInput, normalizeGithubInput } from "./schema";

const base = { email: "new.fellow@example.com", githubLogin: "", role: "FELLOW", cohortId: "", organizationId: "", expiresInDays: 14 };

describe("invitationSchema", () => {
  it("accepts an email invitation", () => {
    expect(invitationSchema.safeParse(base).success).toBe(true);
  });

  it("accepts a GitHub-only invitation", () => {
    expect(invitationSchema.safeParse({ ...base, email: "", githubLogin: "@Example-Maya" }).success).toBe(true);
  });

  it("requires email or GitHub login", () => {
    const result = invitationSchema.safeParse({ ...base, email: "", githubLogin: "" });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain("Add an email address, a GitHub login, or both.");
  });

  it.each(["not-an-email", "a@b", "a b@example.com"])("rejects the email %s", (email) => {
    expect(invitationSchema.safeParse({ ...base, email }).success).toBe(false);
  });

  it.each(["-leading", "trailing-", "double--hyphen", "has space", "a".repeat(40)])("rejects the GitHub login %s", (githubLogin) => {
    expect(invitationSchema.safeParse({ ...base, email: "", githubLogin }).success).toBe(false);
  });

  it("rejects an unknown role", () => {
    expect(invitationSchema.safeParse({ ...base, role: "ADMIN" }).success).toBe(false);
  });

  it("bounds the expiry in days", () => {
    expect(invitationSchema.safeParse({ ...base, expiresInDays: 0 }).success).toBe(false);
    expect(invitationSchema.safeParse({ ...base, expiresInDays: EXPIRY_MAX_DAYS + 1 }).success).toBe(false);
    expect(invitationSchema.safeParse({ ...base, expiresInDays: 2.5 }).success).toBe(false);
    expect(invitationSchema.safeParse({ ...base, expiresInDays: EXPIRY_MAX_DAYS }).success).toBe(true);
  });
});

describe("normalisation and expiry", () => {
  it("lowercases emails and strips a leading @ from GitHub logins", () => {
    expect(normalizeEmailInput("  A@Example.COM ")).toBe("a@example.com");
    expect(normalizeEmailInput("  ")).toBeNull();
    expect(normalizeGithubInput("@Some-Login")).toBe("some-login");
    expect(normalizeGithubInput("")).toBeNull();
  });

  it("adds whole days", () => {
    const now = new Date("2027-01-01T00:00:00Z");
    expect(invitationExpiry(now, 14).toISOString()).toBe("2027-01-15T00:00:00.000Z");
  });
});
