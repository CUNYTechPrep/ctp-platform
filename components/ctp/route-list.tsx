import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Steps in order, drawn as a subway line with a stop for each one. */
export function RouteList({ children, className }: { children: ReactNode; className?: string }) {
  return <ol className={cn("list-none divide-y divide-border overflow-hidden rounded-xl border border-border bg-card text-card-foreground", className)}>{children}</ol>;
}

/**
 * One stop. The line runs from the first stop to the last one, and a stop fills in once it's done.
 * The stop is decoration, so the row has to say in words where it stands.
 */
export function RouteStop({ done = false, children, className }: { done?: boolean; children: ReactNode; className?: string }) {
  return (
    <li
      className={cn(
        "relative flex flex-wrap items-center gap-x-4 gap-y-2 py-4 pr-4 pl-14",
        "before:absolute before:top-0 before:-bottom-px before:left-[26px] before:w-1 before:bg-primary first:before:top-1/2 last:before:bottom-1/2",
        className,
      )}
    >
      <span
        aria-hidden="true"
        data-slot="route-stop"
        data-done={done}
        className={cn("absolute top-1/2 left-4 size-6 -translate-y-1/2 rounded-full border-[5px] border-primary", done ? "bg-primary" : "bg-card")}
      />
      {children}
    </li>
  );
}
