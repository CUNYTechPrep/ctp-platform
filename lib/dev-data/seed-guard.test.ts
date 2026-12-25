import { describe, expect, it } from "vitest";
import { decideSeed, hasMadeUpPeople } from "./seed-guard";

const person = (email: string, day: number) => ({ email, createdAt: new Date(Date.UTC(2027, 0, day)) });
const maya = person("maya.okafor@example.com", 5);
const priya = person("priya.nair@example.com", 5);
const staging = { staging: true };
const elsewhere = { staging: false };

describe("decideSeed", () => {
  it.each([staging, elsewhere])("writes into an empty database, and one of made-up people (%o)", (where) => {
    expect(decideSeed([], where)).toEqual({ ok: true, real: 0 });
    expect(decideSeed([maya, priya], where)).toEqual({ ok: true, real: 0 });
  });

  it("goes on when somebody signed in to staging after it was seeded", () => {
    expect(decideSeed([maya, priya, person("a@ctp.internal", 6)], staging)).toEqual({ ok: true, real: 1 });
  });

  it("refuses the same database when nobody said it's staging", () => {
    expect(decideSeed([maya, priya, person("a@ctp.internal", 6)], elsewhere)).toEqual({ ok: false, real: 1 });
  });

  it("refuses a database that real people were in first, or at the same moment", () => {
    expect(decideSeed([person("a@ctp.internal", 4), maya, priya], staging)).toEqual({ ok: false, real: 1 });
    expect(decideSeed([person("a@ctp.internal", 5), maya, priya], staging)).toEqual({ ok: false, real: 1 });
    expect(decideSeed([person("a@ctp.internal", 4), maya, person("b@ctp.internal", 6)], staging)).toEqual({ ok: false, real: 2 });
  });

  it("refuses a database of real people that was never seeded, as production is", () => {
    expect(decideSeed([person("a@ctp.internal", 6)], staging)).toEqual({ ok: false, real: 1 });
    // A made-up address that isn't one of the seed's own proves nothing.
    expect(decideSeed([person("someone@example.com", 1), person("a@ctp.internal", 6)], staging)).toEqual({ ok: false, real: 1 });
  });
});

describe("hasMadeUpPeople", () => {
  it("finds anybody made up, also when only one of them is left", () => {
    expect(hasMadeUpPeople(["a@ctp.internal", "maya.okafor@example.com"])).toBe(true);
    expect(hasMadeUpPeople(["a@ctp.internal", "aiden.abara.01@example.com"])).toBe(true);
    expect(hasMadeUpPeople(["a@ctp.internal"])).toBe(false);
    expect(hasMadeUpPeople([])).toBe(false);
  });
});
