import { describe, expect, it } from "vitest";

import { fromFlow, onNearestSides, toFlow } from "./diagram-flow";
import { routeArrows, type Box, type Point } from "./diagram-routes";
import { MAX_ARROWS, MAX_PIECES } from "./design-limits";
import { freshId } from "./fresh-id";

describe("the way an arrow goes", () => {
  const box = (x: number, y: number): Box => ({ x, y, width: 152, height: 48 });
  const route = (boxes: Record<string, Box>, ...arrows: [string, string, string?][]) => {
    const routes = routeArrows(arrows.map(([source, target, label], at) => ({ id: String(at), source, target, label })), new Map(Object.entries(boxes)));
    return arrows.map((_, at) => routes.get(String(at))!);
  };
  const lines = (points: Point[]) => points.slice(1).map((point, at) => ({ left: Math.min(point.x, points[at]!.x), right: Math.max(point.x, points[at]!.x), top: Math.min(point.y, points[at]!.y), bottom: Math.max(point.y, points[at]!.y) }));
  const goesThrough = (points: Point[], { x, y, width, height }: Box) => lines(points).some((line) => line.left < x + width && line.right > x && line.top < y + height && line.bottom > y);
  /** Two that run along the same line for a while. */
  const shareALine = (one: Point[], two: Point[]) => lines(one).some((a) => lines(two).some((b) => (a.top === a.bottom && b.top === b.bottom && a.top === b.top && a.left < b.right && b.left < a.right) || (a.left === a.right && b.left === b.right && a.left === b.left && a.top < b.bottom && b.top < a.bottom)));

  it.each([
    [{ x: 280, y: 0 }, ["right", "left"]],
    [{ x: -280, y: 0 }, ["left", "right"]],
    [{ x: 0, y: 190 }, ["bottom", "top"]],
    [{ x: 0, y: -190 }, ["top", "bottom"]],
  ])("is straight to a box at %o", ({ x, y }, sides) => {
    const [straight] = route({ a: box(0, 0), b: box(x, y) }, ["a", "b"]);
    expect(straight).toMatchObject({ sides });
    expect(straight!.points).toHaveLength(2);
  });

  it("goes around a box that's in between", () => {
    const boxes = { a: box(0, 0), b: box(280, 0), c: box(560, 0), d: box(280, 190), e: box(560, 190) };
    for (const { points } of route(boxes, ["a", "c"])) expect(goesThrough(points, boxes.b)).toBe(false);
    for (const { points } of route(boxes, ["a", "e"])) expect([boxes.b, boxes.c, boxes.d].some((other) => goesThrough(points, other))).toBe(false);
  });

  it("gives every arrow of a busy drawing its own line", () => {
    const boxes: Record<string, Box> = { phone: box(0, 0), upload: box(280, 0), files: box(560, 0), queue: box(0, 190), worker: box(280, 190), wall: box(560, 190) };
    const all = route(boxes, ["phone", "upload", "photo"], ["upload", "files", "photo"], ["upload", "queue", "job"], ["queue", "worker", "job"], ["files", "worker", "photo"], ["worker", "files", "small photo"], ["files", "wall", "small photos"]);
    all.forEach(({ points }, at) => {
      for (const other of Object.values(boxes)) expect(goesThrough(points, other)).toBe(false);
      for (const { points: later } of all.slice(at + 1)) expect(shareALine(points, later)).toBe(false);
    });
  });

  it("leaves out an arrow with an end that's gone", () => {
    expect(routeArrows([{ id: "1", source: "a", target: "gone" }], new Map([["a", box(0, 0)]])).size).toBe(0);
  });

  it("keeps up with the biggest drawing", () => {
    const boxes = Object.fromEntries(Array.from({ length: MAX_PIECES }, (_, at) => [String(at), box((at % 6) * 280, Math.floor(at / 6) * 190)]));
    const arrows = Array.from({ length: MAX_ARROWS }, (_, at): [string, string, string] => [String((at * 7) % MAX_PIECES), String((at * 11 + 1) % MAX_PIECES), "photo"]);
    const start = performance.now();
    route(boxes, ...arrows);
    // Slow only next to the drawings people make. This catches a way that takes many seconds, on any computer.
    expect(performance.now() - start).toBeLessThan(3_000);
  });

  it("still gives every arrow a way when the boxes lie on top of each other", () => {
    const boxes = Object.fromEntries(Array.from({ length: MAX_PIECES }, (_, at) => [String(at), box((at * 37) % 150, (at * 11) % 40)]));
    const arrows = Array.from({ length: 40 }, (_, at): [string, string, string] => [String((at * 7) % MAX_PIECES), String((at * 11 + 1) % MAX_PIECES), "photo"]);
    const start = performance.now();
    for (const way of route(boxes, ...arrows)) expect(way.points.length).toBeGreaterThan(1);
    // There are a million ways here, and it stops looking long before that.
    expect(performance.now() - start).toBeLessThan(2_000);
  });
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
  const heights = edges.slice(0, 2).map(({ data }) => (data!.route as { points: { y: number }[] }).points[0]!.y);
  expect(Math.abs(heights[0]! - heights[1]!)).toBeGreaterThanOrEqual(12);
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
