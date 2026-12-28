import { Eye } from "lucide-react";
import type { ReactNode } from "react";

/** A small line that says who sees something. */
export const WhoSees = ({ children }: { children: ReactNode }) => (
  <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
    <Eye className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
    <span>{children}</span>
  </p>
);

/** One part of an advancement page, with who sees it next to its title. */
export function AdvancementCard({ id, title, who, children }: { id: string; title: string; who?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid min-w-0 gap-4 rounded-xl border border-border bg-card p-5 text-card-foreground sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <h2 id={id} className="scroll-mt-20 font-heading text-xl font-semibold">
          {title}
        </h2>
        {who && <WhoSees>{who}</WhoSees>}
      </div>
      {children}
    </section>
  );
}

/** Something longer that opens under a line that looks like a link. */
export function More({ text, children }: { text: string; children: ReactNode }) {
  return (
    <details className="group grid gap-4">
      <summary className="w-fit cursor-pointer font-medium text-link underline underline-offset-4">{text}</summary>
      <div className="mt-4 grid gap-4">{children}</div>
    </details>
  );
}
