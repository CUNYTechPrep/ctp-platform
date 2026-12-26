"use client";

import { Handle, Position, useEdges, useUpdateNodeInternals, type Node, type NodeProps } from "@xyflow/react";
import { Check, KeyRound } from "lucide-react";
import { useEffect, useRef } from "react";

import type { Diagram } from "@/lib/homework/diagram";
import { rowHandle } from "@/lib/homework/diagram-flow";
import { PIECES, type Shape } from "@/lib/homework/diagram-pieces";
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

const TAG = "flex shrink-0 items-center gap-0.5 rounded border border-current px-1 font-sans text-[10px] leading-4 font-semibold";

/** One column. It says when it's the primary key, and when an arrow leaves from it. One that is only pointed at isn't called a key, because they didn't say so. */
function ColumnRow({ column, isKey, pointsAway, pointedAt }: { column: string; isKey: boolean; pointsAway: boolean; pointedAt: boolean }) {
  return (
    <li
      // The last row follows the round corners of the table, or its color would stick out past them.
      className={cn("relative flex items-center gap-1.5 px-3 py-1 font-mono text-[13px] last:rounded-b-[calc(var(--radius-lg)-1px)]", (pointsAway || pointedAt) && "bg-accent text-accent-foreground")}
    >
      <Handle id={rowHandle("left", column)} type="source" position={Position.Left} />
      <Handle id={rowHandle("right", column)} type="source" position={Position.Right} />
      <span className="min-w-0 flex-1 wrap-anywhere">{column}</span>
      {isKey && (
        <span className={TAG}>
          <KeyRound className="size-2.5" aria-hidden="true" /> PK
        </span>
      )}
      {pointsAway && <span className={TAG}>FK</span>}
    </li>
  );
}

function TableNode({ id, label, columns = [], keys = [], here, alreadyWritten }: { id: string; label: string; columns?: string[]; keys?: string[]; here: boolean; alreadyWritten: boolean }) {
  const edges = useEdges();
  const measure = useUpdateNodeInternals();
  const names = columns.join("\n");
  const measured = useRef(names);
  // React Flow finds the rows once by itself, and has to look again when they change.
  useEffect(() => {
    if (measured.current === names) return;
    measured.current = names;
    measure(id);
  }, [measure, id, names]);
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
            <ColumnRow
              key={index}
              column={column}
              isKey={keys.includes(column)}
              pointsAway={edges.some((edge) => edge.source === id && edge.data?.sourceColumn === column)}
              pointedAt={edges.some((edge) => edge.target === id && edge.data?.targetColumn === column)}
            />
          ))
        )}
      </ul>
    </div>
  );
}

type Outline = { /** Drawn in order, so a later one covers an earlier one. */ paths: string[]; /** Keeps the name off the lines. */ room: string };

/** Each shape in a 152 x 48 box, touching the middle of all four sides, where arrows end. */
const OUTLINES: Partial<Record<Shape, Outline>> = {
  cylinder: { paths: ["M1 7v34a75 6 0 0 0 150 0V7a75 6 0 0 0-150 0a75 6 0 0 0 150 0"], room: "pt-3" },
  // A cylinder on its side.
  pipe: { paths: ["M145 1H7a6 23 0 0 0 0 46H145a6 23 0 0 0 0-46a6 23 0 0 0 0 46"], room: "pl-3 pr-5" },
  window: { paths: ["M7 1H145a6 6 0 0 1 6 6V41a6 6 0 0 1-6 6H7a6 6 0 0 1-6-6V7a6 6 0 0 1 6-6Z", "M1 12H151", "M8 6.5h.01M14 6.5h.01M20 6.5h.01"], room: "pt-4" },
  pages: { paths: ["M13 1H147a4 4 0 0 1 4 4V37H13Z", "M7 5H143a4 4 0 0 1 4 4V42H7Z", "M5 9H139a4 4 0 0 1 4 4V43a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4V13a4 4 0 0 1 4-4Z"], room: "pt-3 pr-4" },
  cloud: { paths: ["M22 47C-6 47-5 17 17 17C20 6 38 3 48 9C58-2 94-2 103 8C114 2 133 6 135 17C157 17 158 47 130 47Z"], room: "px-5 pt-[18px]" },
};

/** A table with its columns, or a piece of a system. Pieces are 152 x 48, so an app map's positions fit. A long name makes one taller, because a TA has to be able to read it. */
export function DiagramNode({ id, data }: NodeProps<DiagramFlowNode>) {
  const here = Boolean(data.youAreHere);
  const { icon: Icon, shape } = PIECES[data.kind];
  if (shape === "table") return <TableNode id={id} label={data.label} columns={data.columns} keys={data.keys} here={here} alreadyWritten={Boolean(data.alreadyWritten)} />;
  const outline = OUTLINES[shape];
  const dashed = Boolean(data.alreadyWritten) && !here;
  return (
    <div data-slot="diagram-node" data-shape={shape} className="relative">
      <Handles />
      {here && <HereBadge />}
      {outline && (
        <svg viewBox="0 0 152 48" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full">
          {outline.paths.map((path) => (
            <path
              key={path}
              d={path}
              className={here ? "fill-accent stroke-primary" : "fill-card stroke-muted-foreground"}
              strokeWidth={path.includes("h.01") ? 3 : here ? 2 : 1.25}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={dashed && !path.includes("h.01") ? "4 3" : undefined}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      )}
      <div
        className={cn(
          "relative flex min-h-12 w-[152px] flex-col items-center justify-center px-2 py-1 text-center text-sm leading-tight",
          outline ? outline.room : "rounded-lg border",
          !outline && (here ? "border-2 border-primary bg-accent" : "border-muted-foreground bg-card"),
          !outline && dashed && "border-dashed",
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
