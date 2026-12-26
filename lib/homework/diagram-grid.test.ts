import { describe, expect, it } from "vitest";

import type { Diagram } from "./diagram";
import { GRID, onGrid, placeAt } from "./diagram-grid";

const drawing = (...places: [number, number][]): Diagram => ({ nodes: places.map(([x, y], at) => ({ id: String(at), position: { x, y }, data: { label: String(at), kind: "box" } })), edges: [] });

describe("the grid", () => {
  it("puts every box on the nearest dot, and keeps the ones that lined up in line", () => {
    const { nodes } = onGrid(drawing([3, 190], [280, 190], [-31, 9]));
    expect(nodes.map(({ position }) => [position.x + 0, position.y])).toEqual([[0, 200], [280, 200], [-40, 0]]);
  });

  it("changes nothing that is on it already", () => {
    const there = drawing([0, 0], [280, 200], [-40, 60]);
    expect(onGrid(there)).toEqual(there);
  });

  it("starts new pieces on it", () => {
    for (let at = 0; at < 12; at += 1) expect([placeAt(at).x % GRID, placeAt(at).y % GRID]).toEqual([0, 0]);
  });
});
