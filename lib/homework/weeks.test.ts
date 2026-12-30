import { describe, expect, it } from "vitest";

import { currentWeek, dueAt, formatClassTime, shortClassTime } from "./weeks";

const friday = [
  { week: 1, startsAt: new Date("2027-01-29T15:00:00-05:00") },
  { week: 2, startsAt: new Date("2027-02-05T15:00:00-05:00") },
  { week: 11, startsAt: new Date("2027-04-16T15:00:00-04:00") },
  { week: 12, startsAt: new Date("2027-05-07T15:00:00-04:00") },
];

describe("dueAt", () => {
  it("is the start of the next class", () => expect(dueAt(friday, 1)).toEqual(new Date("2027-02-05T20:00:00Z")));
  it("waits for the class after a break", () => expect(formatClassTime(dueAt(friday, 11)!)).toBe("Friday, May 7 at 3:00 PM"));
  it("has a short form for lists, with the year when it isn't this one", () => {
    // Still December in New York.
    const newYear = new Date("2027-01-01T04:30:00Z");
    expect(shortClassTime(dueAt(friday, 11)!, new Date("2027-02-01T00:00:00Z"))).toBe("Fri, May 7, 3:00 PM");
    expect(shortClassTime(dueAt(friday, 11)!, newYear)).toBe("Fri, May 7, 2027, 3:00 PM");
    expect(shortClassTime(newYear, new Date("2026-12-29T00:00:00Z"))).toBe("Thu, Dec 31, 11:30 PM");
  });
  it("has no answer when there is no later class", () => expect(dueAt(friday, 12)).toBeNull());
});

describe("currentWeek", () => {
  it("is the last class that has started", () => {
    expect(currentWeek(friday, new Date("2027-02-05T14:59:00-05:00"))).toBe(1);
    expect(currentWeek(friday, new Date("2027-02-05T15:00:00-05:00"))).toBe(2);
  });
  it("goes by the date of a class that moved to after the next one", () => {
    const moved = [{ week: 1, startsAt: new Date("2027-02-08T15:00:00-05:00") }, { week: 2, startsAt: new Date("2027-02-05T15:00:00-05:00") }];
    expect(currentWeek(moved, new Date("2027-02-06T12:00:00-05:00"))).toBe(2);
    expect(currentWeek(moved, new Date("2027-02-09T12:00:00-05:00"))).toBe(1);
  });
  it("is the later week when two classes are at the same time, in any order", () => {
    const same = [2, 1].map((week) => ({ week, startsAt: new Date("2027-02-05T15:00:00-05:00") }));
    for (const classes of [same, [...same].reverse()]) expect(currentWeek(classes, new Date("2027-02-06T12:00:00-05:00"))).toBe(2);
  });
  it("is the first week before the first class, and null with no dates", () => {
    expect(currentWeek(friday, new Date("2027-01-01T00:00:00Z"))).toBe(1);
    expect(currentWeek([], new Date())).toBeNull();
  });
});
