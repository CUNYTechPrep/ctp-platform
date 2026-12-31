import type { ReactNode } from "react";

/** Something longer that opens under a line that looks like a link. */
export function More({ text, of, open, children }: { text: string; /** What it's about, for a screen reader, when a page has the same line more than once. */ of?: string; /** From the start. */ open?: boolean; children: ReactNode }) {
  return (
    <details className="group" open={open}>
      <summary className="w-fit cursor-pointer font-medium text-link underline underline-offset-4">{text}{of && <span className="sr-only"> of {of}</span>}</summary>
      <div className="mt-4 grid gap-4">{children}</div>
    </details>
  );
}
