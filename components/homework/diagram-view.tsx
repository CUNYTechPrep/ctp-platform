"use client";

import "@xyflow/react/dist/base.css";
import "./diagram.css";

import { ConnectionMode, ReactFlow, ReactFlowProvider } from "@xyflow/react";
import { useMemo } from "react";

import { diagramEdgeTypes } from "@/components/homework/diagram-edge";
import { diagramNodeTypes } from "@/components/homework/diagram-node";
import type { Diagram } from "@/lib/homework/diagram";
import { toFlow } from "@/lib/homework/diagram-flow";
import { diagramToText } from "@/lib/homework/diagram-text";
import { cn } from "@/lib/utils";

/** A drawing to look at. Screen readers get it as a list. */
export function DiagramView({ diagram, caption, className }: { diagram: Diagram; caption: string; className?: string }) {
  // Finding the arrows' ways takes a moment, and the chat makes the same drawing again on every key.
  const json = JSON.stringify(diagram);
  const { nodes, edges } = useMemo(() => toFlow(JSON.parse(json) as Diagram), [json]);
  const text = useMemo(() => diagramToText(diagram), [diagram]);
  return (
    <figure className="grid gap-2 rounded-lg border border-border bg-background p-3">
      <figcaption className="text-sm font-semibold text-muted-foreground">{caption}</figcaption>
      <div className={cn("ctp-diagram ctp-diagram--view h-56 w-full", className)} aria-hidden="true">
        <ReactFlowProvider>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={diagramNodeTypes}
            edgeTypes={diagramEdgeTypes}
            // Every side of a box can start or end an arrow. Without this, arrows that end on one aren't drawn.
            connectionMode={ConnectionMode.Loose}
            fitView
            fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
            // Far enough out that a wide one still fits on a phone, since nobody can move it.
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
        <p>What&apos;s in it:</p>
        <ul>
          {text.parts.map((part, index) => (
            <li key={index}>{part}</li>
          ))}
        </ul>
        <p>Arrows:</p>
        <ul>
          {text.arrows.map((arrow, index) => (
            <li key={index}>{arrow}</li>
          ))}
        </ul>
        {text.youAreHere && <p>You are here: {text.youAreHere}.</p>}
      </div>
    </figure>
  );
}
