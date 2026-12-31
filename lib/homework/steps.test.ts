import { describe, expect, it } from "vitest";

import type { Progress, WeekItem } from "./fellow";
import { isSettled } from "./progress";
import { stepName, stepsOf } from "./steps";

const item = (slug: string, rest: Partial<WeekItem> = {}): WeekItem => ({ slug, title: `Title of ${slug}`, kind: "CODE", quiz: false, progress: "not-started", shared: false, interviewPrep: false, optional: false, ...rest });
const texts = (items: WeekItem[]) => stepsOf({ week: 5, items, waiting: [] }, "none").map(({ text }) => text);

describe("stepsOf", () => {
  it("links to each piece of homework in the order of the week, and marks the one that's open", () => {
    const items = [item("rooms", { progress: "turned-in" }), item("report", { kind: "WRITING", drawn: true }), item("entry", { kind: "ENTRY" })];
    expect(stepsOf({ week: 5, items, waiting: [] }, "report")).toEqual([
      { text: "Coding", is: "done", href: "/homework/week/5/rooms" },
      { text: "Design", is: "here", href: "/homework/week/5/report" },
      { text: "Weekly entry", is: "ahead", href: "/homework/week/5/entry" },
    ]);
  });

  it.each<Progress>(["not-started", "started", "turned-in", "turned-in-late", "excuse-asked", "excused", "past-due"])("says done for %s only when the week's list does", (progress) => {
    expect(stepsOf({ week: 1, items: [item("one", { progress })], waiting: [] }, "two")[0]!.is).toBe(isSettled(progress) ? "done" : "ahead");
  });

  it("tells two of a kind apart, because the bar needs a name for each", () => {
    expect(texts([item("a"), item("b"), item("c", { kind: "WRITING" }), item("d", { kind: "WRITING", drawn: true })])).toEqual(["Coding 1", "Coding 2", "Writing", "Design"]);
    expect(texts([item("a", { kind: "QUESTIONS", quiz: true }), item("b", { kind: "QUESTIONS" })])).toEqual(["Quiz", "Questions"]);
  });

  it("has one step without a link or a name for what isn't open yet", () => {
    const first = { week: 4, slug: "tidy-notes", title: "Notes that go missing", optional: false };
    const steps = stepsOf({ week: 5, items: [item("rooms")], waiting: [first, first] }, "rooms");
    expect(steps.slice(1)).toEqual([{ text: "Part 2", is: "ahead" }]);
  });
});

it("calls a code problem with a drawing coding", () => {
  expect(stepName({ kind: "CODE", quiz: false, drawn: true })).toBe("Coding");
});
