import { describe, expect, it } from "vitest";

import { NAME_MAX, nameFromGitHub, nameSchema } from "./name";

describe("nameSchema", () => {
  it.each([
    ["  Zoë   Díaz-Núñez ", "Zoë Díaz-Núñez"],
    ["山田 太郎", "山田 太郎"],
    ["Ana\nMaria", "Ana Maria"],
    ["Ana\u202e Maria", "Ana Maria"],
  ])("keeps %j as %j", (typed, kept) => expect(nameSchema.parse(typed)).toBe(kept));

  it.each(["", "   ", "\u200b", "a".repeat(NAME_MAX + 1), 42, null])("refuses %j", (typed) => expect(nameSchema.safeParse(typed).success).toBe(false));
});

it("cuts a GitHub name to fit", () => {
  expect(nameFromGitHub("Ada Lovelace")).toBe("Ada Lovelace");
  expect(nameFromGitHub("a".repeat(500))).toHaveLength(NAME_MAX);
  expect(nameFromGitHub(undefined)).toBe("");
  const kept = nameFromGitHub("😀".repeat(500));
  expect(nameSchema.parse(kept)).toBe(kept);
});
