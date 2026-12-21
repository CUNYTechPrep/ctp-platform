import { describe, expect, it } from "vitest";
import { countRealEmails, isReservedEmail } from "./reserved-email";

describe("isReservedEmail", () => {
  it.each([
    "maya.okafor@example.com",
    "someone@EXAMPLE.ORG",
    "a@example.net",
    "a@mail.example.com",
    "a@school.test",
    "a@anything.example",
    "a@x.invalid",
    "a@dev.localhost",
    "a@example.com.",
  ])("%s is reserved", (email) => {
    expect(isReservedEmail(email)).toBe(true);
  });

  it.each([
    "fellow@gmail.com",
    "staff@cunytechprep.org",
    "a@example.com.evil.io",
    "a@notexample.com",
    "a@testing.io",
    "no-at-sign",
    "@example.com",
    "a@",
  ])("%s is not reserved", (email) => {
    expect(isReservedEmail(email)).toBe(false);
  });
});

describe("countRealEmails", () => {
  it("counts only addresses outside the reserved domains", () => {
    expect(countRealEmails(["a@example.com", "b@gmail.com", "c@x.test", "d@cuny.edu"])).toBe(2);
    expect(countRealEmails([])).toBe(0);
  });
});
