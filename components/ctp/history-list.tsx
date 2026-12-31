import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** What happened to one thing, the oldest first, like the versions of a claim and what a TA wrote about each. */
export function HistoryList({ label, children }: { label: string; /** A HistoryStep for each. */ children: ReactNode }) {
  return <ol aria-label={label} className="grid min-w-0 divide-y divide-border border-y border-border">{children}</ol>;
}

export function HistoryStep({ when, title, done = false, children }: { /** "Feb 23" */ when: string; /** What happened, and who did it. */ title: string; /** It ended well here. The title says so. */ done?: boolean; children?: ReactNode }) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 py-3.5 sm:grid-cols-[5.5rem_auto_minmax(0,1fr)]">
      <p className="text-sm leading-6 text-muted-foreground max-sm:col-start-2 max-sm:row-start-1">{when}</p>
      <span aria-hidden="true" className={cn("mt-1.5 size-3.5 rounded-full border-3 max-sm:col-start-1 max-sm:row-start-1", done ? "border-success bg-success" : "border-primary bg-card")} />
      <div className="grid min-w-0 content-start gap-1 wrap-anywhere max-sm:col-start-2">
        <p className="font-semibold">{title}</p>
        {children}
      </div>
    </li>
  );
}

/** Words that are new since the version before. A line under them shows it, and a screen reader hears where they start and end. */
export const NewWords = ({ children }: { children: ReactNode }) => (
  <ins className="bg-success/15 decoration-success decoration-2 underline-offset-4">
    <span className="sr-only"> (new: </span>
    {children}
    <span className="sr-only">)</span>
  </ins>
);
