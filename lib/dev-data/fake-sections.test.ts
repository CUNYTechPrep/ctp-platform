import { describe, expect, it } from "vitest";

import { sectionsSchema } from "../homework/sections";
import { currentWeek, dueAt } from "../homework/weeks";
import { fakeSections } from "./fake-sections";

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

  it("splits the fellows between the two sections", () => {
    const { sections } = fakeSections(people, new Date());
    expect(sections.map(({ members }) => members.map(({ github }) => github))).toEqual([["a", "c", "f", "i"], ["b", "t", "i"]]);
  });
});
