import { describe, expect, it } from "vitest";

import { lineOf, sprintWords, weeksOffWords } from "./line";

const day = (days: number, hours = 0) => new Date(Date.UTC(2095, 1, 4 + days, 20 + hours));
/** Weeks 1 to 5, with two weeks off after Week 3. */
const classes = [0, 7, 14, 35, 42].map((days, at) => ({ week: at + 1, startsAt: day(days) }));
const states = (now: Date, early?: number) => lineOf(classes, [], now, early).stops.map(({ is }) => is);

describe("the line of a semester", () => {
  it("has one stop for each week, and this one is the week whose class came last", () => {
    expect(states(day(8))).toEqual(["past", "here", "coming", "coming", "coming"]);
    expect(lineOf(classes, [], day(8))).toMatchObject({ phase: "running", opensOn: 2 });
  });

  it("stays on the same week over a break, and says how long it is", () => {
    const line = lineOf(classes, [], day(30));
    expect(line).toMatchObject({ phase: "running", opensOn: 3 });
    expect(line.stops.map(({ weeksOff }) => weeksOff)).toEqual([0, 0, 2, 0, 0]);
    expect([weeksOffWords(1), weeksOffWords(2)]).toEqual(["1 week off", "2 weeks off"]);
  });

  it("doesn't take the change of the clocks for a week off", () => {
    const spring = [new Date("2095-03-11T20:00:00Z"), new Date("2095-03-18T19:00:00Z")].map((startsAt, at) => ({ week: at + 1, startsAt }));
    expect(lineOf(spring, [], day(0)).stops[0]!.weeksOff).toBe(0);
  });

  it("is nowhere before the first class, and a week after the last one", () => {
    expect(states(day(-10))).toEqual(Array(5).fill("coming"));
    expect(lineOf(classes, [], day(-10))).toMatchObject({ phase: "before", opensOn: 1 });
    expect(lineOf(classes, [], day(43))).toMatchObject({ phase: "running", opensOn: 5 });
    expect(states(day(49))).toEqual(Array(5).fill("past"));
    expect(lineOf(classes, [], day(49))).toMatchObject({ phase: "over", opensOn: 5 });
  });

  it("goes by the dates when a week moved to after the next one", () => {
    const moved = [{ week: 1, startsAt: day(9) }, { week: 2, startsAt: day(7) }];
    expect(lineOf(moved, [], day(6)).phase).toBe("before");
    expect(lineOf(moved, [3], day(8))).toMatchObject({ phase: "running", opensOn: 2, stops: [{ is: "coming" }, { is: "here" }, { is: "coming" }] });
    expect(lineOf(moved, [3], day(15))).toMatchObject({ phase: "running", opensOn: 1, stops: [{ is: "here" }, { is: "past" }, { is: "coming" }] });
    expect(lineOf(moved, [], day(17)).phase).toBe("over");
  });

  it("moves on a little before class for the screen in class", () => {
    expect(lineOf(classes, [], day(7, -0.5)).opensOn).toBe(1);
    expect(lineOf(classes, [], day(7, -0.5), 60 * 60 * 1000).opensOn).toBe(2);
  });

  it("keeps a week without a class, and works without any date", () => {
    expect(lineOf(classes, [6, 2], day(8)).stops.at(-1)).toEqual({ week: 6, at: null, is: "coming", weeksOff: 0 });
    expect(lineOf([], [2, 1], day(8))).toMatchObject({ phase: "none", opensOn: 1, stops: [{ week: 1, is: "coming" }, { week: 2, is: "coming" }] });
    expect(lineOf([], [], day(8))).toEqual({ stops: [], phase: "none", opensOn: null });
  });

  it("knows the sprint of a week on a track that has them", () => {
    expect([2, 3, 4, 5, 12, 13].map((week) => sprintWords("WEB_DEV", week))).toEqual([null, "Sprint 1, week 1 of 2", "Sprint 1, week 2 of 2", "Sprint 2, week 1 of 2", "Sprint 5, week 2 of 2", null]);
    expect(sprintWords("DATA_SCIENCE", 3)).toBeNull();
  });
});
