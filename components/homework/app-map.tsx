"use client";

import "@xyflow/react/dist/base.css";
import "./diagram.css";

import { ConnectionMode, ReactFlow, ReactFlowProvider } from "@xyflow/react";
import { useMemo } from "react";

import { diagramNodeTypes } from "@/components/homework/diagram-node";
import type { Diagram } from "@/lib/homework/diagram";
import { toFlow } from "@/lib/homework/diagram-flow";
import { diagramToText } from "@/lib/homework/diagram-text";
import { cn } from "@/lib/utils";

/**
 * The app around a code problem: boxes and arrows, with the part the fellow
 * writes marked "You are here". To look at only. Screen readers get it as a list.
 */
export function AppMap({ map, className }: { map: Diagram; className?: string }) {
  const { nodes, edges } = useMemo(() => toFlow(map), [map]);
  const text = useMemo(() => diagramToText(map), [map]);
  return (
    <figure className={cn("grid gap-2 rounded-lg border border-border bg-background p-3", className)}>
      <figcaption className="text-sm font-semibold text-muted-foreground">Where this code lives</figcaption>
      <div className="ctp-diagram ctp-diagram--view h-56 w-full" aria-hidden="true">
        <ReactFlowProvider>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={diagramNodeTypes}
            // Every side of a box can start or end an arrow. Without this, arrows that end on one aren't drawn.
            connectionMode={ConnectionMode.Loose}
            fitView
            fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
            // Far enough out that a wide map still fits on a phone, since nobody can move it.
            minZoom={0.05}
            nodesDraggable={false}
            nodesConnectable={false}
            nodesFocusable={false}
            edgesFocusable={false}
            elementsSelectable={false}
            panOnDrag={false}
            zoomOnScroll={false}
            zoomOnPinch={false}
            zoomOnDoubleClick={false}
            preventScrolling={false}
            proOptions={{ hideAttribution: true }}
          />
        </ReactFlowProvider>
      </div>
      <div className="sr-only">
        <p>Parts of the app:</p>
        <ul>
          {text.parts.map((part) => (
            <li key={part}>{part}</li>
          ))}
        </ul>
        <p>Arrows:</p>
        <ul>
          {text.arrows.map((arrow) => (
            <li key={arrow}>{arrow}</li>
          ))}
        </ul>
        {text.youAreHere && <p>You are here: {text.youAreHere}.</p>}
      </div>
    </figure>
  );
}
