"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { Check } from "lucide-react";

import type { Diagram } from "@/lib/homework/diagram";
import { cn } from "@/lib/utils";

export type DiagramFlowNode = Node<Diagram["nodes"][number]["data"], "diagram">;

const SIDES = [
  { position: Position.Top, id: "top" },
  { position: Position.Right, id: "right" },
  { position: Position.Bottom, id: "bottom" },
  { position: Position.Left, id: "left" },
] as const;

/** A box, or stored data drawn as a cylinder. Always 152 x 48, so a map's positions fit. */
export function DiagramNode({ data }: NodeProps<DiagramFlowNode>) {
  const here = Boolean(data.youAreHere);
  const cylinder = data.kind === "store";
  return (
    <div data-slot="diagram-node" className="relative">
      {SIDES.map(({ id, position }) => (
        <Handle key={id} id={id} type="source" position={position} />
      ))}
      {here && (
        <span className="absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-primary px-3 py-0.5 text-xs font-semibold text-primary-foreground after:absolute after:left-1/2 after:top-full after:-translate-x-1/2 after:border-x-[5px] after:border-t-[6px] after:border-x-transparent after:border-t-primary after:content-['']">
          You are here
        </span>
      )}
      {cylinder && (
        <svg width="152" height="48" viewBox="0 0 152 48" aria-hidden="true" className="absolute inset-0">
          <path
            d="M1 7v34a75 6 0 0 0 150 0V7a75 6 0 0 0-150 0a75 6 0 0 0 150 0"
            className={here ? "fill-accent stroke-primary" : "fill-card stroke-muted-foreground"}
            strokeWidth={here ? 2 : 1.25}
          />
        </svg>
      )}
      <div
        className={cn(
          "relative flex h-12 w-[152px] flex-col items-center justify-center px-2 text-center text-sm leading-tight",
          !cylinder && "rounded-lg border",
          !cylinder && (here ? "border-2 border-primary bg-accent" : "border-muted-foreground bg-card"),
          !cylinder && data.alreadyWritten && !here && "border-dashed",
          cylinder && "pt-2",
          here ? "text-accent-foreground" : "text-card-foreground",
        )}
      >
        <span className={cn(here && "font-semibold")}>{data.label}</span>
        {here && <span className="text-xs">You write this</span>}
        {data.alreadyWritten && !here && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Check className="size-3" aria-hidden="true" /> Already written
          </span>
        )}
      </div>
    </div>
  );
}

export const diagramNodeTypes = { diagram: DiagramNode };
