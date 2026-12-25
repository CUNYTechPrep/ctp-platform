import { describe, expect, it } from "vitest";

import { sectionsSchema } from "../homework/sections";
import { currentWeek, dueAt } from "../homework/weeks";
import { fakeSections, withTesters } from "./fake-sections";

const people = { fellows: ["a", "b", "c"], fridayTa: "f", tuesdayTa: "t", instructor: "i" };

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

  it("keeps the people who test with their own account in their section", () => {
    const before = fakeSections(people, new Date("2026-12-25T17:00:00Z"));
    const tester = { github: "a-tester", role: "TA" as const, interviewPrep: false };
    const [friday, tuesday] = sectionsSchema.parse(withTesters(before, [{ section: "tuesday", ...tester }])).sections;
    expect(friday!.members).toHaveLength(before.sections[0]!.members.length);
    expect(tuesday!.members).toHaveLength(before.sections[1]!.members.length + 1);
    expect(tuesday!.members.at(-1)).toEqual(tester);
  });

  it("splits the fellows between the two sections", () => {
    const { sections } = fakeSections(people, new Date());
    expect(sections.map(({ members }) => members.map(({ github }) => github))).toEqual([["a", "c", "f", "i"], ["b", "t", "i"]]);
  });
});
