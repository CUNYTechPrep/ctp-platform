import { Check, ChevronRight, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { AppLink } from "@/components/ctp/app-link";
import { cn } from "@/lib/utils";

/** Things that each open something, a whole row for each. For what waits for someone, or what's left this week. For many people or things with columns, use ListTable. */
export function LinkRows({ label, children, className }: { /** For a screen reader, where no heading names them. */ label?: string; /** A LinkRow for each. */ children: ReactNode; className?: string }) {
  return <ul aria-label={label} className={cn("grid min-w-0 divide-y divide-border border-t border-border", className)}>{children}</ul>;
}

export function LinkRow({ href, title, detail, end, is, art, current = false }: {
  href: string;
  title: ReactNode;
  /** A quiet line under it. */
  detail?: ReactNode;
  /** A word or two on the right: what to do there, like "Confirm", or how it stands, like "Started". */
  end?: ReactNode;
  /** `now` is late or waits for them, and `done` needs nothing. `end` has to say it too. */
  is?: "now" | "done";
  /** A small picture before it, like a badge. */
  art?: ReactNode;
  /** It's the one that's open next to the list. */
  current?: boolean;
}) {
  return (
    <li className={cn("relative flex min-h-15 items-center gap-3.5 py-2", current ? "rounded-md bg-primary/10 px-3.5 shadow-[inset_4px_0_0_var(--primary)]" : "hover:bg-muted/60")}>
      {art}
      <div className="min-w-0 flex-1">
        <AppLink href={href} aria-current={current ? "page" : undefined} className="font-semibold wrap-anywhere outline-none after:absolute after:inset-0 after:rounded-md hover:underline hover:underline-offset-4 focus-visible:after:ring-2 focus-visible:after:ring-ring">
          {title}
        </AppLink>
        {detail && <div className="text-sm wrap-anywhere text-muted-foreground">{detail}</div>}
      </div>
      {end && (
        <span className={cn("flex shrink-0 items-center gap-1.5 text-sm font-semibold", is === "now" ? "text-attention" : is === "done" ? "text-success" : "text-link")}>
          {is === "done" && <Check className="size-4" strokeWidth={3} aria-hidden="true" />}
          {end}
        </span>
      )}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </li>
  );
}

/** What can't wait, on top of a page and before everything else. Each one says what's wrong and has the way to fix it. Nothing when there's nothing. */
export function NeedsSomeone({ id, title, items }: { id: string; /** "3 things need someone" */ title: string; items: readonly { what: string; why: ReactNode; href: string; /** "Finish it or move it" */ fix: string }[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={id} className="grid min-w-0 gap-3 rounded-2xl border-2 border-attention bg-card px-5 py-4 text-card-foreground">
      <h2 id={id} className="flex items-center gap-2 font-heading text-lg font-semibold">
        <TriangleAlert className="size-5 shrink-0 text-attention" aria-hidden="true" />
        {title}
      </h2>
      <ul className="grid gap-x-5 md:auto-cols-fr md:grid-flow-col">
        {items.map(({ what, why, href, fix }) => (
          <li key={what} className="grid content-start gap-0.5 border-border py-2.5 max-md:border-t md:py-0 md:not-first:border-l md:not-first:pl-5">
            <p className="font-semibold wrap-anywhere">{what}</p>
            <p className="text-sm text-muted-foreground">{why}</p>
            <AppLink href={href} className="flex min-h-6 w-fit items-center text-sm font-medium text-link underline underline-offset-4">{fix}<span className="sr-only"> ({what})</span></AppLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One thing that waits, in a line of its own, like "One pull request waits for a review". */
export const WaitsLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <AppLink href={href} className="flex min-h-11 w-fit items-center gap-1.5 rounded-full bg-accent px-4 text-sm font-semibold text-accent-foreground outline-none hover:underline hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
    {children}
    <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
  </AppLink>
);
