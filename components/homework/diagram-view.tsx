"use client";

import "@xyflow/react/dist/base.css";
import "./diagram.css";

import { ConnectionMode, Controls, ReactFlow, ReactFlowProvider } from "@xyflow/react";
import { Maximize2 } from "lucide-react";
import { useMemo } from "react";

import { diagramEdgeTypes } from "@/components/homework/diagram-edge";
import { diagramNodeTypes } from "@/components/homework/diagram-node";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { Diagram } from "@/lib/homework/diagram";
import { toFlow } from "@/lib/homework/diagram-flow";
import { diagramToText } from "@/lib/homework/diagram-text";
import { cn } from "@/lib/utils";

type Flow = ReturnType<typeof toFlow>;

/** The drawing itself. Nothing in it changes, and with `moving` they can zoom in and look around. */
function Drawing({ nodes, edges, moving = false }: Flow & { moving?: boolean }) {
  return (
    <ReactFlowProvider>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={diagramNodeTypes}
        edgeTypes={diagramEdgeTypes}
        // Every side of a box can start or end an arrow. Without this, arrows that end on one aren't drawn.
        connectionMode={ConnectionMode.Loose}
        fitView
        fitViewOptions={{ padding: moving ? 0.05 : 0.2, maxZoom: 1 }}
        // Far enough out that a wide one still fits on a phone.
        minZoom={0.05}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={false}
        panOnDrag={moving}
        zoomOnScroll={moving}
        zoomOnPinch={moving}
        zoomOnDoubleClick={moving}
        preventScrolling={moving}
        proOptions={{ hideAttribution: true }}
      >
        {moving && <Controls showInteractive={false} />}
      </ReactFlow>
    </ReactFlowProvider>
  );
}

/** A drawing to look at. Screen readers get it as a list. */
export function DiagramView({ diagram, caption, className }: { diagram: Diagram; caption: string; className?: string }) {
  // Finding the arrows' ways takes a moment, and the chat makes the same drawing again on every key.
  const json = JSON.stringify(diagram);
  const { nodes, edges } = useMemo(() => toFlow(JSON.parse(json) as Diagram), [json]);
  const text = useMemo(() => diagramToText(diagram), [diagram]);
  return (
    <figure className="grid gap-2 rounded-lg border border-border bg-background p-3">
      <div className="flex items-center justify-between gap-2">
        <figcaption className="min-w-0 text-sm font-semibold break-words text-muted-foreground">{caption}</figcaption>
        <Dialog>
          <DialogTrigger asChild>
            <Button type="button" size="icon" variant="ghost" className="size-8 shrink-0" aria-label={`See it bigger: ${caption}`}>
              <Maximize2 aria-hidden="true" />
            </Button>
          </DialogTrigger>
          {/* Growing into view would throw off where React Flow finds the dots, and with them the arrows' ends. */}
          <DialogContent className="data-[state=open]:animate-none! h-[90dvh] max-w-[95vw] grid-rows-[auto_minmax(0,1fr)] p-4">
            <DialogHeader className="pr-8 text-left">
              <DialogTitle className="text-base">{caption}</DialogTitle>
              <DialogDescription>Drag to look around. Pinch, scroll or use the buttons to zoom.</DialogDescription>
            </DialogHeader>
            <div className="ctp-diagram ctp-diagram--view min-h-0">
              <Drawing nodes={nodes} edges={edges} moving />
            </div>
          </DialogContent>
        </Dialog>
      </div>
      <div className={cn("ctp-diagram ctp-diagram--view ctp-diagram--still h-56 w-full", className)} aria-hidden="true">
        <Drawing nodes={nodes} edges={edges} />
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
