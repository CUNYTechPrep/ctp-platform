import { describe, expect, it } from "vitest";
import { isEmailShaped } from "./email-shape";

describe("isEmailShaped", () => {
  it("accepts ordinary addresses", () => {
    expect(isEmailShaped("ana@example.com")).toBe(true);
    expect(isEmailShaped("first.last+tag@sub.example.org")).toBe(true);
  });

  it("rejects blanks, spaces, missing parts and overlong input", () => {
    expect(isEmailShaped("")).toBe(false);
    expect(isEmailShaped("ana example.com")).toBe(false);
    expect(isEmailShaped("ana@example")).toBe(false);
    expect(isEmailShaped("@example.com")).toBe(false);
    expect(isEmailShaped(`${"a".repeat(250)}@x.com`)).toBe(false);
  });
});
