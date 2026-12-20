import { describe, expect, it } from "vitest";

import { isValidSlug, pickAvailableSlug, slugCandidate, slugFromName, slugWithRandomSuffix, SLUG_MAX } from "./slug";

describe("slugFromName", () => {
  it.each([
    ["Maya Okafor", "maya-okafor"],
    ["  Ada   Lovelace  ", "ada-lovelace"],
    ["Zoë Ñúñez", "zoe-nunez"],
    ["O'Brien-Smith", "o-brien-smith"],
    ["Dr. J. R. R. Tolkien", "dr-j-r-r-tolkien"],
  ])("%s -> %s", (name, slug) => {
    expect(slugFromName(name)).toBe(slug);
  });

  it("falls back when the name has no usable characters or is too short", () => {
    expect(slugFromName("!!!")).toBe("member");
    expect(slugFromName("Al")).toBe("member");
    expect(slugFromName("漢字", "fellow")).toBe("fellow");
  });

  it("never exceeds the maximum length or ends with a hyphen", () => {
    const slug = slugFromName("a".repeat(30) + " " + "b".repeat(30));
    expect(slug.length).toBeLessThanOrEqual(SLUG_MAX);
    expect(slug.endsWith("-")).toBe(false);
    expect(isValidSlug(slug)).toBe(true);
  });

  it("always produces a valid slug", () => {
    for (const name of ["Maya Okafor", "x", "--", "Ünïcødé Nâme 2", "a b c d e f g h i j k l m n o p q r s t u v w x y z"]) {
      expect(isValidSlug(slugFromName(name))).toBe(true);
    }
  });
});

describe("slugCandidate and pickAvailableSlug", () => {
  it("adds numeric suffixes starting at 2", () => {
    expect(slugCandidate("maya-okafor", 1)).toBe("maya-okafor");
    expect(slugCandidate("maya-okafor", 2)).toBe("maya-okafor-2");
    expect(slugCandidate("maya-okafor", 3)).toBe("maya-okafor-3");
  });

  it("keeps suffixed candidates within the maximum length", () => {
    const base = "a".repeat(SLUG_MAX);
    const candidate = slugCandidate(base, 12);
    expect(candidate.length).toBeLessThanOrEqual(SLUG_MAX);
    expect(candidate.endsWith("-12")).toBe(true);
    expect(isValidSlug(candidate)).toBe(true);
  });

  it("returns the first free candidate", async () => {
    const taken = new Set(["maya-okafor", "maya-okafor-2"]);
    const slug = await pickAvailableSlug("maya-okafor", async (c) => taken.has(c));
    expect(slug).toBe("maya-okafor-3");
  });

  it("falls back to a random suffix when every numbered candidate is taken", async () => {
    const taken = new Set<string>();
    for (let n = 1; n <= 200; n += 1) taken.add(slugCandidate("member", n));
    const slug = await pickAvailableSlug("member", async (c) => taken.has(c), 200, () => "a1b2c3d4");
    expect(slug).toBe("member-a1b2c3d4");
    expect(isValidSlug(slug)).toBe(true);
  });

  it("tries another random token when the first random slug is taken", async () => {
    const taken = new Set<string>(["member", "member-a1b2c3d4"]);
    const tokens = ["a1b2c3d4", "e5f6a7b8"];
    const slug = await pickAvailableSlug("member", async (c) => taken.has(c), 1, () => tokens.shift() ?? "00000000");
    expect(slug).toBe("member-e5f6a7b8");
  });

  it("fails loudly instead of looping forever", async () => {
    await expect(pickAvailableSlug("x-y", async () => true, 5)).rejects.toThrow("could not find a free profile slug");
  });

  it("keeps the random-suffix slug within the maximum length", () => {
    const slug = slugWithRandomSuffix("a".repeat(SLUG_MAX), "deadbeef");
    expect(slug.length).toBeLessThanOrEqual(SLUG_MAX);
    expect(slug.endsWith("-deadbeef")).toBe(true);
    expect(isValidSlug(slug)).toBe(true);
  });
});

describe("isValidSlug", () => {
  it.each([
    ["ada-lovelace", true],
    ["abc", true],
    ["a1b2", true],
    ["ab", false],
    ["Ada", false],
    ["ada_lovelace", false],
    ["ada--lovelace", false],
    ["-ada", false],
    ["ada-", false],
    ["ada lovelace", false],
    ["a".repeat(SLUG_MAX + 1), false],
  ])("%s -> %s", (value, expected) => {
    expect(isValidSlug(value)).toBe(expected);
  });
});
