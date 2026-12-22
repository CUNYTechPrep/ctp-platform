import { describe, expect, it } from "vitest";

import { sidesFor, toFlow } from "./diagram-flow";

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
