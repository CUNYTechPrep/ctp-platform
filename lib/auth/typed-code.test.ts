import { describe, expect, it } from "vitest";

import { kindOf, untilWords } from "./typed-code";

describe("kindOf", () => {
  it.each([["", "short"], [" - ", "short"], ["12345", "short"], ["12 34 5", "short"], ["123456", "app"], ["123 456", "app"], ["1234567", "app"], ["abcde-23456", "backup"], ["ABCDE 23456", "backup"], ["abc", "backup"]] as const)("%j is %s", (typed, kind) => {
    expect(kindOf(typed)).toBe(kind);
  });
});

it("says a time in New York, in winter and in summer", () => {
  expect(untilWords(new Date("2027-01-29T20:42:00Z"))).toBe("3:42 PM, New York time");
  expect(untilWords(new Date("2027-07-01T04:05:00Z"))).toBe("12:05 AM, New York time");
});
