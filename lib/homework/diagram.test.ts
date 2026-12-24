import { describe, expect, it } from "vitest";

import { appMapSchema, diagramSchema } from "./diagram";
import { diagramToText } from "./diagram-text";

const node = (id: string, data: Record<string, unknown> = {}) => ({ id, position: { x: 0, y: 0 }, data: { label: id, kind: "box", ...data } });

describe("diagramSchema", () => {
  it("drops fields we don't use", () => {
    const parsed = diagramSchema.parse({ nodes: [{ ...node("a"), width: 200, style: { color: "red" } }], edges: [] });
    expect(parsed.nodes[0]).toEqual(node("a"));
  });
  it("refuses two arrows with one id, because only one of them would be drawn", () => {
    const arrow = { id: "e", source: "a", target: "b" };
    const result = diagramSchema.safeParse({ nodes: [node("a"), node("b")], edges: [arrow, { ...arrow, source: "b", target: "a" }] });
    expect(result.error!.issues.map(({ message }) => message)).toEqual(['Two arrows share the id "e".']);
  });
  it("refuses two boxes with one id, and arrows to nowhere", () => {
    const messages = diagramSchema.safeParse({ nodes: [node("a"), node("a")], edges: [{ id: "e", source: "a", target: "b" }] }).error!.issues.map(({ message }) => message);
    expect(messages).toEqual(['Two boxes share the id "a".', `The arrow "e" points at "b", which isn't a box.`]);
  });
  it("wants exactly one You are here on a map", () => {
    expect(appMapSchema.safeParse({ nodes: [node("a")], edges: [] }).success).toBe(false);
    expect(appMapSchema.safeParse({ nodes: [node("a", { youAreHere: true })], edges: [] }).success).toBe(true);
    expect(appMapSchema.safeParse({ nodes: [node("a", { youAreHere: true }), node("b", { youAreHere: true })], edges: [] }).success).toBe(false);
  });
});

it("reads a diagram out as short lists", () => {
  const diagram = diagramSchema.parse({
    nodes: [node("Page", { youAreHere: true }), node("Notes", { kind: "store", alreadyWritten: true }), node("books", { kind: "table", columns: ["id", "title"] })],
    edges: [
      { id: "1", source: "Page", target: "Notes", bothWays: true },
      { id: "2", source: "Notes", target: "books", label: "saves to" },
    ],
  });
  expect(diagramToText(diagram)).toEqual({
    parts: ["Page", "Notes (stored data), already written", "books (table: id, title)"],
    arrows: ["Page and Notes, both ways", "Notes to books: saves to"],
    youAreHere: "Page",
  });
});
