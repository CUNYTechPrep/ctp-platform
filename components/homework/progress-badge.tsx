import { CircleAlert, CircleCheck, CircleDashed, CircleHelp, CirclePlay, CircleSlash, Clock } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { Progress } from "@/lib/homework/fellow";
import { cn } from "@/lib/utils";

export const PROGRESS = {
  "not-started": { label: "Not started", icon: CircleDashed, className: "" },
  started: { label: "Started", icon: CirclePlay, className: "border-transparent bg-secondary text-secondary-foreground" },
  "turned-in": { label: "Turned in", icon: CircleCheck, className: "border-transparent bg-success text-success-foreground" },
  "turned-in-late": { label: "Turned in late", icon: Clock, className: "border-transparent bg-warning text-warning-foreground" },
  "excuse-asked": { label: "Asked to be excused", icon: CircleHelp, className: "border-transparent bg-secondary text-secondary-foreground" },
  excused: { label: "Excused", icon: CircleSlash, className: "border-transparent bg-success text-success-foreground" },
  "past-due": { label: "Past due", icon: CircleAlert, className: "border-transparent bg-destructive text-destructive-foreground" },
} satisfies Record<Progress, { label: string; icon: typeof Clock; className: string }>;

/** What a TA has to look at keeps its color where many of these are together. */
const NEEDS_SOMEONE: readonly Progress[] = ["turned-in-late", "excuse-asked", "past-due"];

/** Where a piece of homework stands. Says it in words, not only in color. */
export function ProgressBadge({ progress, quiet = false, className }: { progress: Progress; /** For a table of many: only what needs someone is filled, and the rest is an icon and plain text. */ quiet?: boolean; className?: string }) {
  const { label, icon: Icon, className: look } = PROGRESS[progress];
  if (quiet && !NEEDS_SOMEONE.includes(progress)) {
    return (
      <span className={cn("inline-flex w-fit shrink-0 items-center gap-1.5 text-sm whitespace-nowrap", (progress === "not-started" || progress === "started") && "text-muted-foreground", className)}>
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        {label}
      </span>
    );
  }
  return (
    <Badge variant="outline" className={cn("w-fit shrink-0 gap-1.5 whitespace-nowrap", look, className)}>
      <Icon className="size-3.5" aria-hidden="true" />
      {label}
    </Badge>
  );
}
