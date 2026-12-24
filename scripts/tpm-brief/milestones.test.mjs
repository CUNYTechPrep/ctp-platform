import { describe, expect, it } from "vitest";
import { CLASSES } from "./calendar.mjs";
import { planMilestones } from "./milestones.mjs";

describe("planMilestones", () => {
  it("makes Weeks 3 to 13, due on the Friday class", () => {
    const { create, update } = planMilestones(CLASSES, []);
    expect(create.map((milestone) => milestone.title)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((week) => `Week ${week}`));
    expect(create[0].due_on).toBe("2027-02-19T12:00:00Z");
    expect(update).toEqual([]);
  });

  it("leaves a week alone when it has two milestones, and says which", () => {
    const plan = planMilestones(CLASSES, [
      { number: 1, title: "Week 5", due_on: null },
      { number: 2, title: "Week 5: access control", due_on: null },
    ]);
    expect(plan.twice).toEqual([5]);
    expect([plan.create.length, plan.update.length]).toEqual([10, 0]);
  });

  it("fixes a wrong date, and leaves the rest alone", () => {
    const { create, update } = planMilestones(CLASSES, [
      { number: 1, title: "Week 3", due_on: "2027-02-19T08:00:00Z" },
      { number: 2, title: "week 4: demos", due_on: null },
      { number: 3, title: "Demo night", due_on: null },
    ]);
    expect(create.length).toBe(9);
    expect(update).toEqual([{ number: 2, title: "week 4: demos", due_on: "2027-02-26T12:00:00Z" }]);
  });
});
