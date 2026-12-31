import { AlertTriangle } from "lucide-react";
import type { ReactNode } from "react";

import type { Line } from "@/lib/team-plan/timeline";

export const Outside = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} className="text-link underline underline-offset-4">{children}</a>;

export const LineText = ({ parts }: Pick<Line, "parts">) => parts.map(({ text, url }, at) => (url ? <Outside key={at} href={url}>{text}</Outside> : <span key={at}>{text}</span>));

/** What waits for what, one sentence each. */
export const Lines = ({ of, label }: { of: readonly Line[]; label?: string }) => (
  <ul aria-label={label} className="grid gap-3">
    {of.map(({ id, warn, parts }) => (
      <li key={id} className="flex items-start gap-2">
        {warn && <AlertTriangle aria-hidden="true" className="mt-1 size-4 shrink-0 text-chart-2" />}
        <span className="min-w-0 wrap-anywhere"><LineText parts={parts} /></span>
      </li>
    ))}
  </ul>
);
