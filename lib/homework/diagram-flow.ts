// Between the saved diagram and what React Flow draws, both ways.

import { MarkerType, type Edge } from "@xyflow/react";

import type { Diagram } from "./diagram";
import { routeArrows, type Box, type Point } from "./diagram-routes";

const ARROW = { type: MarkerType.ArrowClosed, width: 18, height: 18, color: "var(--muted-foreground)" };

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

type Placed = { id: string; position: Point; measured?: { width?: number; height?: number }; data?: Partial<Diagram["nodes"][number]["data"]> };

/** How big a box is on the page (diagram-node.tsx). A guess until it has been measured. */
function boxOf({ position, measured, data }: Placed): Box {
  const table = data?.kind === "table";
  const lines = Math.ceil((data?.label?.length ?? 0) / 14);
  return { ...position, width: measured?.width ?? (table ? TABLE_WIDTH : 152), height: measured?.height ?? (table ? 33 + 29 * Math.max(1, data?.columns?.length ?? 0) : Math.max(48, 8 + 18 * lines)) };
}

/** The same arrows, going around the boxes where they are now, and on the rows they belong to. */
export function onNearestSides(edges: Edge[], nodes: Placed[]): Edge[] {
  const places = new Map(nodes.map((node) => [node.id, node]));
  const fellowDrew = !nodes.some(({ data }) => data?.youAreHere);
  const row = (node: Placed | undefined, column: unknown) => (typeof column === "string" && node?.data?.columns?.includes(column) ? column : undefined);
  const rowsOf = (edge: Edge) => [row(places.get(edge.source), edge.data?.sourceColumn), row(places.get(edge.target), edge.data?.targetColumn)] as const;
  const routes = routeArrows(
    edges.filter((edge) => !rowsOf(edge).some(Boolean)).map(({ id, source, target, label }) => ({ id, source, target, label: typeof label === "string" ? label : undefined })),
    new Map(nodes.map((node) => [node.id, boxOf(node)])),
  );
  return edges.map((edge) => {
    const [from, to] = [places.get(edge.source), places.get(edge.target)];
    if (!from || !to) return edge;
    const [out, into] = rowsOf(edge);
    if (out ?? into) {
      const [sourceSide, targetSide] = rowSidesFor(from.position, to.position);
      return { ...edge, type: "smoothstep", sourceHandle: out ? `${sourceSide}:${out}` : sourceSide, targetHandle: into ? `${targetSide}:${into}` : targetSide };
    }
    const route = routes.get(edge.id);
    if (!route) return edge;
    // Dashed until it's on a column.
    const loose = fellowDrew && from.data?.kind === "table" && to.data?.kind === "table";
    return { ...edge, type: "routed", sourceHandle: route.sides[0], targetHandle: route.sides[1], data: { ...edge.data, route }, ...(loose ? { style: { strokeDasharray: "6 4" } } : {}) };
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
