import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** How much of something is done or used. The words say it, and the bar only shows it. For a limit over time, use QuotaGraph. */
export function Meter({ name, says, part, is = "going", pace, beside = false, className }: {
  name: ReactNode;
  /** "3 of 4 features done" */
  says?: ReactNode;
  /** From 0 to 1. */
  part: number;
  /** `done` is green, for work that's finished. */
  is?: "going" | "done";
  /** Where it would be on pace, from 0 to 1. The words have to say it too. */
  pace?: { at: number; says: ReactNode };
  /** The name is beside the bar, so the bar lines up with the lanes of a SprintRoom under it. */
  beside?: boolean;
  className?: string;
}) {
  const percent = (value: number) => `${Math.min(Math.max(value, 0), 1) * 100}%`;
  return (
    <div className={cn("grid min-w-0 gap-1.5", beside && "md:grid-cols-[9.25rem_minmax(0,1fr)] md:items-center md:gap-x-3", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <p className="font-medium wrap-anywhere">{name}</p>
        {says && <p className="text-muted-foreground">{says}</p>}
      </div>
      <div aria-hidden="true" className={cn("relative h-2 rounded-full bg-input/30", pace && "my-1")}>
        <div className={cn("h-full rounded-full", is === "done" ? "bg-success" : "bg-primary")} style={{ width: percent(part) }} />
        {pace && <span className="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-foreground" style={{ left: percent(pace.at) }} />}
      </div>
      {pace && <p className={cn("flex items-center gap-1.5 text-sm text-muted-foreground", beside && "md:col-start-2")}><span aria-hidden="true" className="h-3.5 w-0.5 bg-foreground" />{pace.says}</p>}
    </div>
  );
}

/** A few numbers beside each other. */
export function Figures({ children }: { /** A Figure for each. */ children: ReactNode }) {
  return <dl className="grid gap-3 sm:auto-cols-fr sm:grid-flow-col">{children}</dl>;
}
export const Figure = ({ name, value, note }: { name: string; value: ReactNode; note?: ReactNode }) => (
  <div className="grid min-w-0 content-start gap-0.5 rounded-xl border border-border px-4 py-3">
    <dt className="text-sm text-muted-foreground">{name}</dt>
    <dd>
      <span className="block font-heading text-2xl font-semibold tabular-nums">{value}</span>
      {note && <span className="text-sm text-muted-foreground">{note}</span>}
    </dd>
  </div>
);
