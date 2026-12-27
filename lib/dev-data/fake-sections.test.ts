import { describe, expect, it } from "vitest";

import { sectionsSchema } from "../homework/sections";
import { currentWeek, dueAt } from "../homework/weeks";
import { fakeSections, fakeSpringStart } from "./fake-sections";

const people = { fellows: ["a", "b", "c"], fridayTas: ["f"], tuesdayTas: ["t"], instructors: ["i", "j"] };

describe("fakeSections", () => {
  it.each(["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26"])("has week 2 open on %s, due on the right weekday", (day) => {
    const now = new Date(`${day}T17:00:00Z`);
    const { sections } = sectionsSchema.parse(fakeSections(people, now));
    for (const [index, weekday] of [[0, 5], [1, 2]] as const) {
      const classes = sections[index]!.classes.map(({ week, startsAt }) => ({ week, startsAt: new Date(startsAt) }));
      const due = dueAt(classes, 2)!;
      expect(currentWeek(classes, now)).toBe(2);
      expect(due.getTime()).toBeGreaterThan(now.getTime());
      expect(due.getUTCDay()).toBe(weekday);
    }
  });

  it("keeps the class at the time in its name when the clocks change", () => {
    const time = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
    for (const now of ["2027-02-20T12:00:00Z", "2026-10-20T12:00:00Z"]) {
      const { sections } = fakeSections(people, new Date(now));
      expect(sections.map(({ name, classes }) => [name, [...new Set(classes.map(({ startsAt }) => time.format(new Date(startsAt)).replace(/\u202f/g, " ")))]])).toEqual([["Friday 3:00 PM", ["3:00 PM"]], ["Tuesday 6:30 PM", ["6:30 PM"]]]);
    }
  });

  it("starts the semester no later than its classes", () => {
    for (const now of ["2026-12-27T05:00:00Z", "2027-01-24T12:00:00Z", "2027-03-01T12:00:00Z"].map((at) => new Date(at))) {
      const first = fakeSections(people, now).sections.flatMap(({ classes }) => classes.map(({ startsAt }) => startsAt)).sort()[0]!;
      expect(fakeSpringStart(now) <= first.slice(0, 10) || now >= new Date("2027-01-25")).toBe(true);
    }
    expect(fakeSpringStart(new Date("2027-03-01T12:00:00Z"))).toBe("2027-01-25");
  });

  it("splits the fellows between the two sections", () => {
    const { sections } = fakeSections(people, new Date());
    expect(sections.map(({ members }) => members.map(({ github }) => github))).toEqual([["a", "c", "f", "i", "j"], ["b", "t", "i", "j"]]);
  });
});
