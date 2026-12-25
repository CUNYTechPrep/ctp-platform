"use client";

import { BaseEdge, getSmoothStepPath, Position, type EdgeProps } from "@xyflow/react";

import type { Point, Route } from "@/lib/homework/diagram-routes";

const CORNER = 6;

/** A line through the points, with round corners. */
function pathThrough(points: Point[]): string {
  return points
    .map((point, at) => {
      const [before, after] = [points[at - 1], points[at + 1]];
      if (!before) return `M${point.x} ${point.y}`;
      if (!after) return `L${point.x} ${point.y}`;
      const toward = (other: Point) => {
        const length = Math.hypot(other.x - point.x, other.y - point.y) || 1;
        const step = Math.min(CORNER, length / 2) / length;
        return `${point.x + (other.x - point.x) * step} ${point.y + (other.y - point.y) * step}`;
      };
      return `L${toward(before)}Q${point.x} ${point.y} ${toward(after)}`;
    })
    .join("");
}

/** The route, moved to where the box really is. A long name can make one a bit taller than the route thought. */
function onTheBoxes({ points, shifts }: Route, start: Point & { position: Position }, end: Point & { position: Position }): Point[] {
  const moved = points.map((point) => ({ ...point }));
  const move = (tip: Point, next: Point, { x, y, position }: typeof start, shift: number) => {
    const sideways = position === Position.Left || position === Position.Right;
    Object.assign(tip, sideways ? { x, y: y + shift } : { x: x + shift, y });
    if (moved.length > 2) Object.assign(next, sideways ? { y: tip.y } : { x: tip.x });
  };
  move(moved[0]!, moved[1]!, start, shifts[0]);
  move(moved.at(-1)!, moved.at(-2)!, end, shifts[1]);
  return moved;
}

/** An arrow that goes around the other boxes and arrows (diagram-routes.ts). */
function RoutedEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, label, markerEnd, markerStart, style, interactionWidth, data }: EdgeProps) {
  const route = data?.route as Route | undefined;
  const [plain, x, y] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  const path = route ? pathThrough(onTheBoxes(route, { x: sourceX, y: sourceY, position: sourcePosition }, { x: targetX, y: targetY, position: targetPosition })) : plain;
  return <BaseEdge id={id} path={path} label={label} labelX={route?.label.x ?? x} labelY={route?.label.y ?? y} labelShowBg markerEnd={markerEnd} markerStart={markerStart} style={style} interactionWidth={interactionWidth} />;
}

export const diagramEdgeTypes = { routed: RoutedEdge };
