"use client";

import { BaseEdge, getSmoothStepPath, Position, type EdgeProps } from "@xyflow/react";

/** Half the space between two arrows that go opposite ways. */
const APART = 9;
/** How far along each one bends and has its words, from where it starts. Less than half, so the two never meet. */
const ALONG = 0.32;

/** One of two arrows between the same boxes that go opposite ways. On one line, only one of them could be read. */
function ApartEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, label, markerEnd, markerStart, style, interactionWidth }: EdgeProps) {
  const sideways = sourcePosition === Position.Left || sourcePosition === Position.Right;
  const forward = sideways ? targetX > sourceX : targetY > sourceY;
  const shift = forward ? -APART : APART;
  const [fromX, fromY, toX, toY] = sideways ? [sourceX, sourceY + shift, targetX, targetY + shift] : [sourceX + shift, sourceY, targetX + shift, targetY];
  const centerX = sideways ? fromX + (toX - fromX) * ALONG : (fromX + toX) / 2;
  const centerY = sideways ? (fromY + toY) / 2 : fromY + (toY - fromY) * ALONG;
  const [path] = getSmoothStepPath({ sourceX: fromX, sourceY: fromY, targetX: toX, targetY: toY, sourcePosition, targetPosition, centerX, centerY });
  // Words sit above their arrow (diagram.css). On the lower of two flat ones that's on top of the other, so they go under it.
  const under = sideways && !forward && Math.abs(toY - fromY) < 30 ? 28 : 0;
  return <BaseEdge id={id} path={path} label={label} labelX={centerX} labelY={centerY + under} labelShowBg markerEnd={markerEnd} markerStart={markerStart} style={style} interactionWidth={interactionWidth} />;
}

export const diagramEdgeTypes = { apart: ApartEdge };
