// Between the saved diagram and what React Flow draws.

import { MarkerType, type Edge } from "@xyflow/react";

import type { Diagram } from "./diagram";

type Point = { x: number; y: number };
const ARROW = { type: MarkerType.ArrowClosed, width: 18, height: 18, color: "var(--muted-foreground)" };

/** The sides an arrow leaves and enters by, from where the two boxes sit. Every box is the same size, so their corners are enough. */
export function sidesFor(from: Point, to: Point): [string, string] {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? ["right", "left"] : ["left", "right"];
  return dy >= 0 ? ["bottom", "top"] : ["top", "bottom"];
}

export function toFlowEdge(edge: Diagram["edges"][number], nodes: { id: string; position: Point }[]): Edge {
  const at = (id: string) => nodes.find((node) => node.id === id)?.position ?? { x: 0, y: 0 };
  const [sourceHandle, targetHandle] = sidesFor(at(edge.source), at(edge.target));
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle,
    targetHandle,
    label: edge.label,
    type: "smoothstep",
    markerEnd: ARROW,
    markerStart: edge.bothWays ? ARROW : undefined,
    data: { bothWays: Boolean(edge.bothWays) },
  };
}

export function toFlow(diagram: Diagram) {
  return {
    nodes: diagram.nodes.map((node) => ({ ...node, type: "diagram" as const })),
    edges: diagram.edges.map((edge) => toFlowEdge(edge, diagram.nodes)),
  };
}
