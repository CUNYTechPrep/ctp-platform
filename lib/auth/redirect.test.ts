import { describe, expect, it } from "vitest";

import { AFTER_SIGN_IN, safeNextPath } from "./redirect";

it("ends signing in on the dashboard", () => {
  expect(AFTER_SIGN_IN).toBe("/me");
});

describe("safeNextPath", () => {
  it.each([
    ["/me", "/me"],
    ["/me?tab=profile", "/me?tab=profile"],
    ["/directory/maya-okafor", "/directory/maya-okafor"],
    ["/", "/"],
  ])("keeps same-origin path %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    "https://evil.example",
    "http://evil.example/me",
    "//evil.example",
    "/\\evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "javascript:alert(1)",
    "me",
    "",
    " /me",
    "/me\u0000",
    "/me\u007f",
  ])("rejects %j and falls back", (input) => {
    expect(safeNextPath(input)).toBe("/");
    expect(safeNextPath(input, "/me")).toBe("/me");
  });

  it("rejects non-strings and overlong values", () => {
    expect(safeNextPath(undefined)).toBe("/");
    expect(safeNextPath(["/me"])).toBe("/");
    expect(safeNextPath("/" + "a".repeat(3000))).toBe("/");
  });
});
