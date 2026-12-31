import { Eye } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** A small line that says who sees something. */
export const WhoSees = ({ children }: { children: ReactNode }) => (
  <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
    <Eye className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
    <span>{children}</span>
  </p>
);

/** One part of a page. `main` is for the one that people are here for: it has a blue edge, and a page has one at most. */
export function PageCard({ id, title, help, end, who, main = false, wide = false, children }: {
  id: string;
  title: string;
  /** The help icon about it. */
  help?: ReactNode;
  /** A few words on the right, like "4 left". */
  end?: ReactNode;
  /** Only where it differs from who sees the page. */
  who?: string;
  main?: boolean;
  /** For a table with a column for each week. */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      data-wide={wide || undefined}
      data-main={main || undefined}
      className={cn("grid min-w-0 content-start gap-4 rounded-2xl border bg-card p-5 text-card-foreground sm:px-6", main ? "border-2 border-primary shadow-xl shadow-primary/15" : "border-border")}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <div className="flex min-w-0 items-center gap-1">
          <h2 id={id} className={cn("scroll-mt-20 font-heading font-semibold wrap-anywhere", main ? "text-2xl" : "text-xl")}>
            {title}
          </h2>
          {help}
        </div>
        {end && <div className="text-sm text-muted-foreground">{end}</div>}
        {who && <WhoSees>{who}</WhoSees>}
      </div>
      {children}
    </section>
  );
}
