import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Something to know beside the work, that asks for nothing: what a TA wrote, or what someone said last week. For who can see a page, use WhoSeesIt. */
export function QuietBox({ label, children, className }: { /** What it is, in a few words. */ label: string; children: ReactNode; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn("grid min-w-0 content-start gap-1 rounded-xl bg-muted px-4.5 py-3.5 wrap-anywhere", className)}>
      <p aria-hidden="true" className="text-sm font-semibold text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}
