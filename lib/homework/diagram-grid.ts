// The grid that a drawing sits on, so boxes line up without careful dragging.

import type { Diagram } from "./diagram";
import type { Point } from "./diagram-routes";

export const GRID = 20;

const snap = (value: number) => Math.round(value / GRID) * GRID;

/** The same drawing with every box on the grid. Boxes that lined up still do. */
export const onGrid = (diagram: Diagram): Diagram => ({ ...diagram, nodes: diagram.nodes.map((node) => ({ ...node, position: { x: snap(node.position.x), y: snap(node.position.y) } })) });

/** Where the pieces go in a new drawing: three in a row, then the next row. */
export const placeAt = (at: number): Point => ({ x: (at % 3) * 280, y: Math.floor(at / 3) * 200 });
