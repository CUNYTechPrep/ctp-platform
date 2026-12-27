import Link from "next/link";

import type { DecisionRecord } from "@/lib/dev-help/menu";
import { Badge } from "@/components/ui/badge";

/** Every decision record, the newest first. */
export function RecordsList({ records }: { records: DecisionRecord[] }) {
  return (
    <section aria-labelledby="all-records">
      <h2 id="all-records" className="mt-10 mb-3 scroll-mt-24 font-heading text-2xl font-semibold">
        All records
      </h2>
      <ul className="grid gap-2">
        {records.map(({ url, title, date, status }) => (
          <li key={url} className="grid gap-1 rounded-lg border border-border bg-card px-4 py-3 sm:grid-cols-[7rem_minmax(0,1fr)_auto] sm:items-center sm:gap-4">
            <time dateTime={date} className="text-sm text-muted-foreground tabular-nums">
              {date}
            </time>
            <Link href={url} className="font-medium text-link underline underline-offset-4">
              {title}
            </Link>
            {status && <Badge variant="outline">{status}</Badge>}
          </li>
        ))}
      </ul>
    </section>
  );
}
