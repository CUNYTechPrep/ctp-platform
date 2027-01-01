import { describe, expect, it } from "vitest";

import { between, clashesOf, clashOf, nudgeOf, placed, waitLines } from "./clashes";
import { barsOf, type FeatureState, type Line, type TimelineFeature, type Wait } from "./timeline";

const day = (date: number, hour = 20) => new Date(Date.UTC(2027, 0, date, hour));
const feature = (title: string, due: Date | null, team = "Owls") => ({ id: title, title, url: `#${title}`, team, teamId: team, due });
const on = (title: string, due: Date | null, team = "Larks", state: FeatureState = "open"): Wait["by"] => ({ is: "feature", state, ...feature(title, due, team) });
const text = (lines: readonly Line[]) => lines.map(({ parts }) => parts.map((part) => part.text).join(""));

describe("two features in each other's way", () => {
  const blocked = feature("Badges", day(15));
  it("is one that waits for another due the same day, later, late or without a week", () => {
    expect(clashOf({ blocked, by: on("List", day(15)) })).toBe("same day");
    // Two sections have class at different times of a day.
    expect(clashOf({ blocked, by: on("List", day(15, 15)) })).toBe("same day");
    expect(clashOf({ blocked, by: on("List", day(14)) })).toBeNull();
    expect(clashOf({ blocked, by: on("List", day(22)) })).toBe("after");
    expect(clashOf({ blocked, by: on("List", null) })).toBe("no week");
    expect(clashOf({ blocked, by: on("List", day(8), "Larks", "late") })).toBe("late");
  });
  it("isn't one when the platform doesn't know the date", () => {
    expect(clashOf({ blocked: feature("Badges", null), by: on("List", day(15)) })).toBeNull();
    expect(clashOf({ blocked, by: { is: "hidden", team: "Boats" } })).toBeNull();
    expect(clashOf({ blocked, by: { is: "other", title: "An idea", url: "#" } })).toBeNull();
  });
});

it("says what waits for what, with what's in the way first", () => {
  expect(text(waitLines([
    { blocked: feature("A", null), by: { is: "hidden", team: "Boats" } },
    { blocked: feature("L", day(29)), by: on("M", day(22)) },
    { blocked: feature("B", day(15)), by: on("C", day(15)) },
    { blocked: feature("D", day(8)), by: on("E", day(22)) },
    { blocked: feature("F", day(20)), by: on("G", day(5), "Larks", "late") },
    { blocked: feature("H", day(15)), by: on("I", null) },
    { blocked: feature("J", day(1)), by: { is: "other", title: "K", url: "#" } },
    { blocked: feature("N", null), by: on("O", null) },
  ]))).toEqual([
    "F can't start until Larks finishes G. That's late: it was due Jan 5.",
    "B can't start until Larks finishes C, and both are due Jan 15.",
    "H can't start until Larks finishes I, and nobody planned that yet.",
    "D can't start until Larks finishes E, and that's due Jan 22, after this one on Jan 8.",
    "J (Owls) waits for K, which isn't one of the features here.",
    "L (Owls) waits for M (Larks). That's due Jan 22.",
    "A (Owls) waits for something in the private repo of Boats.",
    "N (Owls) waits for O (Larks), which nobody planned yet.",
  ]);
});

describe("the plan of a sprint", () => {
  const sprint = { from: day(1), until: day(15) };
  const says = (waits: Wait[], id: string, you = true) => text(clashesOf(waits, { id, you }, sprint).clashes.map(({ line }) => line));
  const wait: Wait = { blocked: feature("Badges", day(15)), by: on("List", day(15)) };
  it("warns both teams, each in its own words", () => {
    expect(says([wait], "Owls")).toEqual(["You can't start Badges until Larks finishes List, and both are due Jan 15."]);
    expect(says([wait], "Larks")).toEqual(["Owls can't start Badges until you finish List, and both are due Jan 15."]);
    expect(says([wait], "Boats")).toEqual([]);
    expect(says([wait], "Owls", false)).toEqual(["Badges can't start until Larks finishes List, and both are due Jan 15."]);
  });
  it("has two features of one team too, and every pair of a chain", () => {
    const chain: Wait[] = [{ blocked: feature("C", day(15)), by: on("B", day(15), "Owls") }, { blocked: feature("B", day(15)), by: on("A", day(15), "Owls") }];
    expect(says(chain, "Owls")).toEqual(["You can't start B until you finish A, and both are due Jan 15.", "You can't start C until you finish B, and both are due Jan 15."]);
  });
  it("is about this sprint, and counts what's late from before", () => {
    expect(says([{ blocked: feature("Badges", day(29)), by: on("List", day(29)) }], "Owls")).toEqual([]);
    expect(says([{ blocked: feature("Badges", day(8)), by: on("List", new Date("2026-12-18T20:00:00Z"), "Larks", "late") }], "Larks")).toEqual(["Owls can't start Badges until you finish List. That's late: it was due Dec 18."]);
    // The other section's class is earlier on the same day.
    expect(says([{ blocked: feature("Badges", new Date(day(15).getTime() + 5 * 60 * 60 * 1000)), by: on("List", null) }], "Larks")).toHaveLength(1);
    // The other team can still do its part earlier.
    expect(says([{ blocked: feature("Badges", day(8)), by: on("List", day(22)) }], "Larks")).toHaveLength(1);
  });
  it("says that something in a private repo is waited for, without a date", () => {
    const hidden: Wait = { blocked: feature("Badges", day(8)), by: { is: "hidden", team: "Boats" } };
    const { clashes, waits } = clashesOf([hidden], { id: "Owls", you: true }, sprint);
    expect(clashes).toEqual([]);
    expect(text(waits)).toEqual(["Badges waits for something in the private repo of Boats. The platform can't tell when that's due, so ask them."]);
  });
});

it("has only what's blocked between the teams of an app", () => {
  const waits: Wait[] = [{ blocked: feature("A", day(15)), by: on("B", day(15)) }, { blocked: feature("A", day(15)), by: on("C", day(15), "Owls") }, { blocked: feature("A", day(15)), by: on("D", day(15), "Boats") }, { blocked: feature("A", day(15)), by: on("E", day(8)) }];
  expect(text(between(waits, ["Owls", "Larks"]))).toEqual(["A can't start until Larks finishes B, and both are due Jan 15."]);
});

it("starts one that waits on the day the other is due, and has only its end when there's no room", () => {
  const bar = (id: string): TimelineFeature => ({ id, number: 1, title: id, url: "#", week: 1, from: day(1), due: day(15), state: "open" });
  const at = (waits: Wait[]) => placed([bar("A")], waits)[0]!;
  const blocked = feature("A", day(15));
  expect(at([])).toMatchObject({ from: day(1), clash: false, tight: false });
  expect(at([{ blocked, by: on("B", day(8)) }])).toMatchObject({ from: day(8), clash: false, tight: false });
  expect(at([{ blocked, by: on("B", day(8), "Larks", "late") }])).toMatchObject({ from: day(8), clash: true, tight: false });
  expect(at([{ blocked, by: on("B", day(15)) }, { blocked, by: on("C", day(8)) }])).toMatchObject({ clash: true, tight: true });
  expect(at([{ blocked, by: on("B", null) }])).toMatchObject({ clash: true, tight: true });
  expect(at([{ blocked, by: { is: "hidden", team: "Boats" } }])).toMatchObject({ clash: false, tight: false });
  expect(barsOf(placed([bar("A")], [{ blocked, by: on("B", day(8)) }]), { from: day(1), until: day(15) })[0]).toMatchObject({ left: 50, width: 50 });
});

describe("the question when everything is due at the end", () => {
  const its = (number: number, done = false) => ({ number, title: `Feature ${number}`, url: `#${number}`, done });
  const week = (date: number | null, ...features: ReturnType<typeof its>[]) => ({ due: date === null ? null : day(date), features });
  it("names one that's waited for first, or else the oldest", () => {
    expect(nudgeOf([week(8), week(15, its(4), its(2))], [], "Owls")).toEqual({ all: day(15), by: day(8), first: { title: "Feature 2", url: "#2", waitedFor: false } });
    const waits: Wait[] = [{ blocked: feature("A", day(15), "Larks"), by: { ...on("Feature 4", day(15), "Owls"), url: "#4" } as Wait["by"] }];
    expect(nudgeOf([week(8), week(15, its(4), its(2))], waits, "Owls")!.first).toEqual({ title: "Feature 4", url: "#4", waitedFor: true });
  });
  it("is gone once one is due earlier, at any class of a long sprint", () => {
    expect(nudgeOf([week(8, its(1)), week(15, its(4), its(2))], [], "Owls")).toBeNull();
    expect(nudgeOf([week(8, its(1)), week(15), week(22, its(4), its(2))], [], "Owls")).toBeNull();
    expect(nudgeOf([week(8), week(15), week(22, its(4), its(2))], [], "Owls")).toMatchObject({ all: day(22), by: day(15) });
  });
  it("needs two open ones, and an earlier class", () => {
    expect(nudgeOf([week(8), week(15, its(4), its(2, true))], [], "Owls")).toBeNull();
    expect(nudgeOf([week(null), week(15, its(4), its(2))], [], "Owls")).toBeNull();
    expect(nudgeOf([week(15, its(4), its(2))], [], "Owls")).toBeNull();
    expect(nudgeOf([], [], "Owls")).toBeNull();
  });
});
