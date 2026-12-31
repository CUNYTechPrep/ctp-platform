import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

/** Something longer that opens under a line that looks like a link, or under a row as wide as the page (`row`). */
export function More({ text, of, open, row = false, children }: { text: string; /** What it's about, for a screen reader, when a page has the same line more than once. */ of?: string; /** From the start. */ open?: boolean; /** For a list that belongs to the ones around it, like the Backlog under a chart. */ row?: boolean; children: ReactNode }) {
  const says = <>{text}{of && <span className="sr-only"> of {of}</span>}</>;
  if (row)
    return (
      <details className="group/more rounded-xl border border-border bg-card text-card-foreground" open={open}>
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-2 font-medium outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 wrap-anywhere">{says}</span>
          <ChevronDown className="size-4 shrink-0 text-link group-open/more:rotate-180" aria-hidden="true" />
        </summary>
        <div className="grid gap-4 border-t border-border p-4">{children}</div>
      </details>
    );
  return (
    <details className="group" open={open}>
      <summary className="w-fit cursor-pointer font-medium text-link underline underline-offset-4">{says}</summary>
      <div className="mt-4 grid gap-4">{children}</div>
    </details>
  );
}
