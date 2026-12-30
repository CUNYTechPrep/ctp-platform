import { Check } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** A few stops on a subway line: down on a phone, and across where there's room. For a list with a row for each stop, use RouteList. */
export function RouteLine({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <ol aria-label={label} className={cn("grid list-none sm:auto-cols-fr sm:grid-flow-col", className)}>
      {children}
    </ol>
  );
}

/**
 * One stop. It fills in once it's done, and the one that's on now is larger.
 * The stop is decoration, so what's in it has to say in words where it stands.
 */
export function LineStop({ is, children, className }: { is: "done" | "here" | "ahead"; children: ReactNode; className?: string }) {
  return (
    <li
      aria-current={is === "here" ? "step" : undefined}
      className={cn(
        "relative min-w-0 pb-5 pl-14 last:pb-0 sm:px-2 sm:pt-12 sm:pb-0 sm:text-center",
        // From the stop before it to the one after it.
        "before:absolute before:top-0 before:bottom-0 before:left-4 before:w-1 before:bg-primary first:before:top-4 last:before:bottom-auto last:before:h-4 only:before:hidden",
        "sm:before:top-4 sm:before:right-0 sm:before:bottom-auto sm:before:left-0 sm:before:h-1 sm:before:w-auto sm:first:before:top-4 sm:first:before:left-1/2 sm:last:before:right-1/2 sm:last:before:h-1",
        className,
      )}
    >
      <span aria-hidden="true" className="absolute top-0 left-0 flex size-9 items-center justify-center sm:left-1/2 sm:-translate-x-1/2">
        <span
          data-slot="line-stop"
          data-is={is}
          className={cn("flex items-center justify-center rounded-full border-primary", is === "here" ? "size-9 border-[7px] bg-highlight" : cn("size-6 border-[5px]", is === "done" ? "bg-primary text-primary-foreground" : "bg-card"))}
        >
          {is === "done" && <Check strokeWidth={4} className="size-3.5" />}
        </span>
      </span>
      {children}
    </li>
  );
}
