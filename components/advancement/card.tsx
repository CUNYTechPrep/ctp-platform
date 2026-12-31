import { Eye } from "lucide-react";
import type { ReactNode } from "react";

/** Where text and lists stop, so a line stays easy to read. A part with a table that needs the width says data-wide. */
export const READING = "*:not-data-wide:max-w-3xl [&_p]:max-w-prose";

/** A small line that says who sees something. */
export const WhoSees = ({ children }: { children: ReactNode }) => (
  <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
    <Eye className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
    <span>{children}</span>
  </p>
);

/** One part of an advancement page, with who sees it next to its title. */
export function AdvancementCard({ id, title, help, who, action, wide = false, children }: { id: string; title: string; /** The help icon about it. */ help?: ReactNode; /** Only where it differs from who sees the page. */ who?: string; /** A button about all of it. */ action?: ReactNode; /** For a table with a column for each week. */ wide?: boolean; children: ReactNode }) {
  return (
    <section aria-labelledby={id} data-wide={wide || undefined} className="grid min-w-0 gap-4 rounded-xl border border-border bg-card p-5 text-card-foreground sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <div className="flex min-w-0 items-center gap-1">
          <h2 id={id} className="scroll-mt-20 font-heading text-xl font-semibold">
            {title}
          </h2>
          {help}
        </div>
        {who && <WhoSees>{who}</WhoSees>}
        {action}
      </div>
      {children}
    </section>
  );
}

/** Something longer that opens under a line that looks like a link. */
export function More({ text, of, open, children }: { text: string; /** What it's about, for a screen reader, when a page has the same line more than once. */ of?: string; /** From the start. */ open?: boolean; children: ReactNode }) {
  return (
    <details className="group" open={open}>
      <summary className="w-fit cursor-pointer font-medium text-link underline underline-offset-4">{text}{of && <span className="sr-only"> of {of}</span>}</summary>
      <div className="mt-4 grid gap-4">{children}</div>
    </details>
  );
}
