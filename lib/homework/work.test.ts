import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { NO_CLAIMS } from "./entry";
import { hintBlock, HINTS_A_DAY } from "./hints";
import { startOfDayInNewYork } from "./weeks";
import { isUntouched, workHash } from "./work";

const starters = { typescript: "function f() {\n  // Your code here\n}", python: "def f():\n    pass" };
const work = (values: Partial<Parameters<typeof workHash>[0]> = {}) => ({ body: "", claims: NO_CLAIMS, language: "typescript" as const, drafts: {}, answers: [], ...values });

const item = (kind: "CODE" | "WRITING" | "TICK", diagrams: "NONE" | "TABLES" = "NONE") => ({ kind, diagrams });
const drawing = (x = 0, columns = ["id"], explanation = "") => ({ title: "", explanation, diagram: { nodes: [{ id: "a", position: { x, y: 0 }, data: { label: "books", kind: "table" as const, columns } }], edges: [] } });

describe("isUntouched", () => {
  it("is true until they've written something of their own, in the language that's open", () => {
    expect(isUntouched(item("CODE"), work(), starters)).toBe(true);
    expect(isUntouched(item("CODE"), work({ drafts: { typescript: `${starters.typescript}\n\n` } }), starters)).toBe(true);
    expect(isUntouched(item("CODE"), work({ drafts: { typescript: "function f() { return 1 }" } }), starters)).toBe(false);
    expect(isUntouched(item("CODE"), work({ drafts: { python: "def f(): return 1" } }), starters)).toBe(true);
    expect(isUntouched(item("WRITING"), work({ body: " \n" }), {})).toBe(true);
    expect(isUntouched(item("WRITING"), work({ body: "One." }), {})).toBe(false);
    expect(isUntouched(item("TICK"), work(), {})).toBe(false);
  });
});

it("a drawing counts once it has a box or some words in it", () => {
  const empty = { ...drawing(), diagram: { nodes: [], edges: [] } };
  expect(isUntouched(item("WRITING", "TABLES"), work({ body: "ignored", answers: [empty] }), {})).toBe(true);
  expect(isUntouched(item("WRITING", "TABLES"), work({ answers: [drawing()] }), {})).toBe(false);
  expect(isUntouched(item("WRITING", "TABLES"), work({ answers: [{ ...empty, explanation: "One table." }] }), {})).toBe(false);
});

it("workHash changes with a column and not with where a box sits", () => {
  const hash = (...answers: ReturnType<typeof drawing>[]) => workHash(work({ answers }));
  expect(hash(drawing(0))).toBe(hash(drawing(300)));
  expect(hash(drawing(0, ["id"]))).not.toBe(hash(drawing(0, ["id", "title"])));
  expect(hash(drawing(0, ["id"], "a"))).not.toBe(hash(drawing(0, ["id"], "b")));
});

it("workHash changes with the words and not with the spaces", () => {
  const named = (label: string, column: string) => workHash(work({ answers: [{ title: "", explanation: "", diagram: { nodes: [{ id: "a", position: { x: 0, y: 0 }, data: { label, kind: "table", columns: [column] } }], edges: [] } }] }));
  expect(named("pet table", "pet id")).toBe(named("pet  table", "pet  id"));
  expect(named("pet table", "pet id")).not.toBe(named("pet table", "id"));
  // The same as before there were drawings, so a hint given then still counts.
  expect(workHash(work({ body: "a" }))).toBe(createHash("sha256").update(JSON.stringify(["a", "", ""])).digest("hex"));
  expect(workHash(work({ body: "a b" }))).toBe(workHash(work({ body: "a\n\n  b " })));
  expect(workHash(work({ body: "a b" }))).not.toBe(workHash(work({ body: "a c" })));
  expect(workHash(work({ drafts: { typescript: "x" } }))).not.toBe(workHash(work({ drafts: { python: "x" } })));
});

it("hintBlock says the first thing that is in the way", () => {
  const open = { given: 1, lastHash: "old", hash: "new", untouched: false, today: 1, closed: false };
  expect(hintBlock(open)).toBeNull();
  expect(hintBlock({ ...open, lastHash: "new" })).toBe("locked");
  expect(hintBlock({ ...open, untouched: true })).toBe("empty");
  expect(hintBlock({ ...open, today: HINTS_A_DAY })).toBe("limit");
  expect(hintBlock({ ...open, closed: true })).toBe("closed");
  expect(hintBlock({ ...open, given: 4, today: HINTS_A_DAY })).toBe("done");
});

it("the day starts at midnight in New York, winter and summer", () => {
  expect(startOfDayInNewYork(new Date("2027-02-02T04:30:15.250Z"))).toEqual(new Date("2027-02-01T05:00:00Z"));
  expect(startOfDayInNewYork(new Date("2027-04-02T04:30:00Z"))).toEqual(new Date("2027-04-02T04:00:00Z"));
  // The two days when the clocks change after midnight.
  expect(startOfDayInNewYork(new Date("2027-03-14T07:30:00Z"))).toEqual(new Date("2027-03-14T05:00:00Z"));
  expect(startOfDayInNewYork(new Date("2027-11-07T07:30:00Z"))).toEqual(new Date("2027-11-07T04:00:00Z"));
});
