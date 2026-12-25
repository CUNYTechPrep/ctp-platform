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

/** Tables are this wide (w-44 in diagram-node.tsx), so closer than this they're above each other. */
const TABLE_WIDTH = 176;

/** An arrow on a column can only leave or enter by the left or the right. */
function rowSidesFor(from: Point, to: Point): [string, string] {
  if (to.x - from.x >= TABLE_WIDTH) return ["right", "left"];
  return from.x - to.x >= TABLE_WIDTH ? ["left", "right"] : ["right", "right"];
}

/** Every row of a table has one of these on its left and on its right. */
export const rowHandle = (side: "left" | "right", column: string) => `${side}:${column}`;
/** The column a handle is on. Undefined for one on the whole box. */
export const columnOf = (handle: string | null | undefined) => (handle?.includes(":") ? handle.slice(handle.indexOf(":") + 1) : undefined);

type Placed = { id: string; position: Point; data?: Partial<Diagram["nodes"][number]["data"]> };

/** The same arrows, on the nearest sides of where the boxes are now, and on the rows they belong to. */
export function onNearestSides(edges: Edge[], nodes: Placed[]): Edge[] {
  const places = new Map(nodes.map((node) => [node.id, node]));
  const fellowDrew = !nodes.some(({ data }) => data?.youAreHere);
  const ways = new Set(edges.map(({ source, target }) => `${source}\n${target}`));
  return edges.map((edge) => {
    const [from, to] = [places.get(edge.source), places.get(edge.target)];
    if (!from || !to) return edge;
    const row = ({ data }: Placed, column: unknown) => (typeof column === "string" && data?.columns?.includes(column) ? column : undefined);
    const [out, into] = [row(from, edge.data?.sourceColumn), row(to, edge.data?.targetColumn)];
    const [sourceSide, targetSide] = (out ?? into) ? rowSidesFor(from.position, to.position) : sidesFor(from.position, to.position);
    // Dashed until it's on a column.
    const loose = fellowDrew && from.data?.kind === "table" && to.data?.kind === "table" && !out && !into;
    // Another one goes the other way, so they're drawn next to each other (diagram-edge.tsx).
    const apart = !out && !into && ways.has(`${edge.target}\n${edge.source}`);
    return { ...edge, type: apart ? "apart" : "smoothstep", sourceHandle: out ? `${sourceSide}:${out}` : sourceSide, targetHandle: into ? `${targetSide}:${into}` : targetSide, ...(loose ? { style: { strokeDasharray: "6 4" } } : {}) };
  });
}

export function toFlowEdge(edge: Diagram["edges"][number]): Edge {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    label: edge.label,
    type: "smoothstep",
    markerEnd: ARROW,
    markerStart: edge.bothWays ? ARROW : undefined,
    data: { bothWays: Boolean(edge.bothWays), sourceColumn: edge.sourceColumn, targetColumn: edge.targetColumn },
  };
}

export function toFlow(diagram: Diagram) {
  return {
    nodes: diagram.nodes.map((node) => ({ ...node, type: "diagram" as const })),
    edges: onNearestSides(diagram.edges.map(toFlowEdge), diagram.nodes),
  };
}

type FlowNode = { id: string; position: Point; data: Diagram["nodes"][number]["data"] };

/** Back to what is saved: names, places and data, with no sizes or styles. An arrow lets go of a column that's gone. */
export function fromFlow(nodes: FlowNode[], edges: Edge[]): Diagram {
  const columns = new Map(nodes.map(({ id, data }) => [id, data.columns ?? []]));
  const there = (id: string, column: unknown) => typeof column === "string" && Boolean(columns.get(id)?.includes(column));
  return {
    nodes: nodes.map(({ id, position, data }) => ({ id, position: { x: Math.round(position.x), y: Math.round(position.y) }, data })),
    edges: edges.map(({ id, source, target, label, data }) => ({
      id,
      source,
      target,
      ...(there(source, data?.sourceColumn) ? { sourceColumn: data!.sourceColumn as string } : {}),
      ...(there(target, data?.targetColumn) ? { targetColumn: data!.targetColumn as string } : {}),
      ...(data?.bothWays ? { bothWays: true } : {}),
      ...(typeof label === "string" && label !== "" ? { label } : {}),
    })),
  };
}
