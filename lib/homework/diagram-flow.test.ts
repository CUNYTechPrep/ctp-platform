import { describe, expect, it } from "vitest";

import { fromFlow, onNearestSides, sidesFor, toFlow } from "./diagram-flow";
import { freshId } from "./fresh-id";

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

it("moves an arrow to the nearest sides when a box moves", () => {
  const { edges } = toFlow({ nodes: [], edges: [{ id: "1", source: "a", target: "b" }, { id: "2", source: "a", target: "gone" }] });
  const at = (x: number, y: number) => [{ id: "a", position: { x: 0, y: 0 } }, { id: "b", position: { x, y } }];
  expect(onNearestSides(edges, at(200, 0))[0]).toMatchObject({ sourceHandle: "right", targetHandle: "left" });
  expect(onNearestSides(edges, at(0, 200))[0]).toMatchObject({ sourceHandle: "bottom", targetHandle: "top" });
  expect(onNearestSides(edges, at(0, 200))[1]).toBe(edges[1]);
});

it("draws two arrows that go opposite ways next to each other", () => {
  const node = (id: string, x: number) => ({ id, position: { x, y: 0 }, data: { label: id, kind: "box" as const } });
  const { edges } = toFlow({ nodes: [node("a", 0), node("b", 200), node("c", 400)], edges: [{ id: "1", source: "a", target: "b" }, { id: "2", source: "b", target: "a" }, { id: "3", source: "b", target: "c" }] });
  expect(edges.map(({ type }) => type)).toEqual(["apart", "apart", "smoothstep"]);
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

describe("an arrow on columns", () => {
  const table = (id: string, x: number, columns: string[]) => ({ id, position: { x, y: 0 }, data: { label: id, kind: "table" as const, columns } });
  const edges = [{ id: "1", source: "a", target: "b", sourceColumn: "b_id", targetColumn: "id" }];
  const ends = (x: number) => toFlow({ nodes: [table("a", 0, ["b_id"]), table("b", x, ["id"])], edges }).edges[0]!;

  it("leaves and enters by the rows, on the sides that face each other", () => {
    expect(ends(280)).toMatchObject({ sourceHandle: "right:b_id", targetHandle: "left:id" });
    expect(ends(-280)).toMatchObject({ sourceHandle: "left:b_id", targetHandle: "right:id" });
    // One above the other: around the side.
    expect(ends(0)).toMatchObject({ sourceHandle: "right:b_id", targetHandle: "right:id" });
    expect(ends(280).style).toBeUndefined();
  });

  it("goes back to the table when its column is gone, and is dashed then", () => {
    const { nodes, edges: drawn } = toFlow({ nodes: [table("a", 0, []), table("b", 280, [])], edges });
    expect(drawn[0]).toMatchObject({ sourceHandle: "right", targetHandle: "left", style: { strokeDasharray: "6 4" } });
    expect(fromFlow(nodes, drawn).edges).toEqual([{ id: "1", source: "a", target: "b" }]);
  });
});
