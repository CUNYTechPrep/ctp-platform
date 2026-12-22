import { describe, expect, it } from "vitest";

import { freshId, fromFlow, sidesFor, toFlow } from "./diagram-flow";

describe("sidesFor", () => {
  it.each([
    [{ x: 200, y: 0 }, ["right", "left"]],
    [{ x: -200, y: 50 }, ["left", "right"]],
    [{ x: 0, y: 110 }, ["bottom", "top"]],
    [{ x: 10, y: -110 }, ["top", "bottom"]],
  ])("takes the short way to %o", (to, sides) => expect(sidesFor({ x: 0, y: 0 }, to)).toEqual(sides));
});

it("puts an arrowhead on both ends only when the arrow goes both ways", () => {
  const node = (id: string, x: number) => ({ id, position: { x, y: 0 }, data: { label: id, kind: "box" as const } });
  const { edges } = toFlow({ nodes: [node("a", 0), node("b", 200)], edges: [{ id: "1", source: "a", target: "b", bothWays: true }, { id: "2", source: "a", target: "b" }] });
  expect(edges.map((edge) => [Boolean(edge.markerStart), Boolean(edge.markerEnd)])).toEqual([[true, true], [false, true]]);
});

it("comes back the same after a trip through React Flow", () => {
  const diagram = {
    nodes: [
      { id: "a", position: { x: 0, y: 0 }, data: { label: "Books", kind: "table" as const, columns: ["id"] } },
      { id: "b", position: { x: 200, y: 10 }, data: { label: "Loans", kind: "table" as const, columns: [] } },
    ],
    edges: [{ id: "1", source: "a", target: "b", label: "one to many" }, { id: "2", source: "b", target: "a", bothWays: true }],
  };
  const { nodes, edges } = toFlow(diagram);
  expect(fromFlow(nodes, edges)).toEqual(diagram);
});

it("freshId makes a name into an id nothing else has", () => {
  expect(freshId("Late fees!", [])).toBe("late-fees");
  expect(freshId("Late fees", [{ id: "late-fees" }, { id: "late-fees-2" }])).toBe("late-fees-3");
  expect(freshId("書", [])).toBe("piece");
});
