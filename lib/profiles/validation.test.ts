import { describe, expect, it } from "vitest";

import { isHttpUrl, LIMITS, normalizeSkills, profileData, profileSchema } from "./validation";

const valid = {
  name: "Maya Okafor",
  slug: "maya-okafor",
  headline: "Web development fellow",
  bio: "Building things.",
  pronouns: "she/her",
  location: "Queens, NY",
  websiteUrl: "https://example.com/maya",
  linkedinUrl: "",
  githubUrl: "http://github.com/maya",
  skills: ["TypeScript", "React"],
  visibility: "PLATFORM" as const,
};

describe("profileSchema", () => {
  it("accepts a complete profile", () => {
    expect(profileSchema.safeParse(valid).success).toBe(true);
  });

  it("accepts blank optional fields", () => {
    const result = profileSchema.safeParse({ ...valid, headline: "", bio: "", websiteUrl: "", skills: [] });
    expect(result.success).toBe(true);
  });

  it("rejects an invalid slug", () => {
    const result = profileSchema.safeParse({ ...valid, slug: "Not Valid" });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain("lowercase letters");
  });

  it.each([
    ["javascript:alert(1)"],
    ["data:text/html,hi"],
    ["mailto:someone@example.com"],
    ["ftp://example.com/file"],
    ["not a url"],
    ["//example.com"],
  ])("rejects a non-http(s) URL: %s", (url) => {
    expect(profileSchema.safeParse({ ...valid, websiteUrl: url }).success).toBe(false);
  });

  it("enforces length limits", () => {
    expect(profileSchema.safeParse({ ...valid, headline: "h".repeat(LIMITS.headline + 1) }).success).toBe(false);
    expect(profileSchema.safeParse({ ...valid, bio: "b".repeat(LIMITS.bio + 1) }).success).toBe(false);
    expect(profileSchema.safeParse({ ...valid, skills: Array.from({ length: LIMITS.skills + 1 }, (_, i) => `s${i}`) }).success).toBe(false);
    expect(profileSchema.safeParse({ ...valid, skills: ["x".repeat(LIMITS.skill + 1)] }).success).toBe(false);
  });

  it("rejects an unknown visibility", () => {
    expect(profileSchema.safeParse({ ...valid, visibility: "FRIENDS" }).success).toBe(false);
  });

  it("rejects a non-string where a string is expected", () => {
    expect(profileSchema.safeParse({ ...valid, bio: 42 }).success).toBe(false);
  });
});

describe("isHttpUrl", () => {
  it("accepts http and https with a host", () => {
    expect(isHttpUrl("https://example.com")).toBe(true);
    expect(isHttpUrl("http://localhost:8787/x")).toBe(true);
  });
  it("rejects other schemes and garbage", () => {
    expect(isHttpUrl("javascript://x")).toBe(false);
    expect(isHttpUrl("https://")).toBe(false);
    expect(isHttpUrl("")).toBe(false);
  });
  it("requires an explicit scheme prefix, whatever case", () => {
    expect(isHttpUrl("https:example.com/profile")).toBe(false);
    expect(isHttpUrl("http:example.com")).toBe(false);
    expect(isHttpUrl("HTTPS://example.com/profile")).toBe(true);
    expect(isHttpUrl("Http://example.com")).toBe(true);
  });
});

describe("normalizeSkills and profileData", () => {
  it("trims, drops blanks and removes case-insensitive duplicates, keeping the first spelling", () => {
    expect(normalizeSkills(["  React ", "react", "", "TypeScript", "  "])).toEqual(["React", "TypeScript"]);
  });

  it("stores blank text as null", () => {
    const data = profileData({ ...valid, headline: "", bio: "", websiteUrl: "", linkedinUrl: "", githubUrl: "", pronouns: "", location: "" });
    expect(data.headline).toBeNull();
    expect(data.bio).toBeNull();
    expect(data.websiteUrl).toBeNull();
    expect(data.location).toBeNull();
    expect(data.skills).toEqual(["TypeScript", "React"]);
  });
});
