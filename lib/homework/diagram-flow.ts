// Between the saved diagram and what React Flow draws, both ways.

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

type FlowNode = { id: string; position: Point; data: Diagram["nodes"][number]["data"] };

/** Back to what is saved: names, places and data, with no sizes or styles. */
export function fromFlow(nodes: FlowNode[], edges: Edge[]): Diagram {
  return {
    nodes: nodes.map(({ id, position, data }) => ({ id, position: { x: Math.round(position.x), y: Math.round(position.y) }, data })),
    edges: edges.map(({ id, source, target, label, data }) => ({
      id,
      source,
      target,
      ...(data?.bothWays ? { bothWays: true } : {}),
      ...(typeof label === "string" && label !== "" ? { label } : {}),
    })),
  };
}

/** An id made from a name, that nothing else has. */
export function freshId(name: string, taken: { id: string }[]): string {
  const base = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "piece";
  const ids = new Set(taken.map(({ id }) => id));
  let id = base;
  for (let count = 2; ids.has(id); count += 1) id = `${base}-${count}`;
  return id;
}
