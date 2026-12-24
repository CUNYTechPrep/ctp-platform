"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { Check } from "lucide-react";

import type { Diagram } from "@/lib/homework/diagram";
import { PIECES } from "@/lib/homework/diagram-pieces";
import { cn } from "@/lib/utils";

export type DiagramFlowNode = Node<Diagram["nodes"][number]["data"], "diagram">;

const SIDES = [
  { position: Position.Top, id: "top" },
  { position: Position.Right, id: "right" },
  { position: Position.Bottom, id: "bottom" },
  { position: Position.Left, id: "left" },
] as const;

/** Every side can start or end an arrow. */
function Handles() {
  return SIDES.map(({ id, position }) => <Handle key={id} id={id} type="source" position={position} />);
}

function HereBadge() {
  return (
    <span className="absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-primary px-3 py-0.5 text-xs font-semibold text-primary-foreground after:absolute after:left-1/2 after:top-full after:-translate-x-1/2 after:border-x-[5px] after:border-t-[6px] after:border-x-transparent after:border-t-primary after:content-['']">
      You are here
    </span>
  );
}

function TableNode({ label, columns = [], here, alreadyWritten }: { label: string; columns?: string[]; here: boolean; alreadyWritten: boolean }) {
  return (
    <div data-slot="diagram-node" className={cn("relative w-44 rounded-lg border bg-card text-sm text-card-foreground", here ? "border-2 border-primary" : "border-muted-foreground", alreadyWritten && !here && "border-dashed")}>
      <Handles />
      {here && <HereBadge />}
      <div className="wrap-anywhere rounded-t-lg border-b border-muted-foreground bg-muted px-3 py-1.5 font-semibold">{label}</div>
      <ul className="divide-y divide-border">
        {columns.length === 0 ? (
          <li className="px-3 py-1 text-muted-foreground">No columns yet</li>
        ) : (
          columns.map((column, index) => (
            <li key={index} className="px-3 py-1 font-mono wrap-anywhere text-[13px]">
              {column}
            </li>
          ))
        )}
      </ul>
    </div>
  );
}

/** A table with its columns, or a piece of a system. Pieces are 152 x 48, so an app map's positions fit. A long name makes one taller, because a TA has to be able to read it. */
export function DiagramNode({ data }: NodeProps<DiagramFlowNode>) {
  const here = Boolean(data.youAreHere);
  const { icon: Icon, shape } = PIECES[data.kind];
  if (shape === "table") return <TableNode label={data.label} columns={data.columns} here={here} alreadyWritten={Boolean(data.alreadyWritten)} />;
  const cylinder = shape === "cylinder";
  return (
    <div data-slot="diagram-node" className="relative">
      <Handles />
      {here && <HereBadge />}
      {cylinder && (
        <svg viewBox="0 0 152 48" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full">
          <path
            d="M1 7v34a75 6 0 0 0 150 0V7a75 6 0 0 0-150 0a75 6 0 0 0 150 0"
            className={here ? "fill-accent stroke-primary" : "fill-card stroke-muted-foreground"}
            strokeWidth={here ? 2 : 1.25}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      <div
        className={cn(
          "relative flex min-h-12 w-[152px] flex-col items-center justify-center px-2 py-1 text-center text-sm leading-tight",
          !cylinder && "rounded-lg border",
          !cylinder && (here ? "border-2 border-primary bg-accent" : "border-muted-foreground bg-card"),
          !cylinder && data.alreadyWritten && !here && "border-dashed",
          cylinder && "pt-3",
          here ? "text-accent-foreground" : "text-card-foreground",
        )}
      >
        <span className={cn("flex max-w-full items-center gap-1.5", here && "font-semibold")}>
          {data.kind !== "box" && data.kind !== "store" && <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
          <span className="min-w-0 wrap-anywhere">{data.label}</span>
        </span>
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
