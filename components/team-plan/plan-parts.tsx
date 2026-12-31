import type { ReactNode } from "react";

import { AppLink } from "@/components/ctp/app-link";

/** One line of a list, with a link to GitHub. */
export function Row({ url, number, title, kind, note, end }: { url: string; number?: number; title: string; /** Only for one that isn't a feature. */ kind?: string | null; note?: ReactNode; end?: ReactNode }) {
  return (
    <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <span className="grid min-w-0 flex-1 gap-0.5">
        <AppLink href={url} className="w-fit max-w-full text-link underline underline-offset-4 wrap-anywhere">
          {title}
          {number !== undefined && <span className="text-muted-foreground"> #{number}{kind && `, ${kind}`}</span>}
        </AppLink>
        {note && <span className="text-sm text-muted-foreground">{note}</span>}
      </span>
      {end}
    </li>
  );
}

export const Rows = ({ label, children }: { label: string; children: ReactNode }) => (
  <ul aria-label={label} className="grid divide-y divide-border">
    {children}
  </ul>
);
