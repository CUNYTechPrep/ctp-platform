import Link from "next/link";

import { QuotaGraph } from "@/components/homework/quota-graph";
import type { DayLimit } from "@/lib/homework/limits-today";

const TIME = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric" });
const moment = (date: Date) => TIME.format(date).replace(/\u202f/g, " ");

/** For a fellow: how much of today's limits they used, and what's left. */
export function DayLimits({ limits }: { limits: DayLimit[] }) {
  return (
    <section aria-labelledby="day-limits" className="mt-12 grid min-w-0 gap-3">
      <div>
        <h2 id="day-limits" className="font-heading text-xl font-semibold">Your AI help today</h2>
        <p className="max-w-prose text-muted-foreground">
          These start over at midnight, New York time. Each problem has <Link href="/docs/ai-limits" className="text-link underline underline-offset-4">limits of its own</Link> too.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {limits.map(({ name, quota, times }) => (
          <QuotaGraph key={name} name={name} quota={quota} steps={times.map((at, index) => ({ at, used: index + 1 }))} amount={String} moment={moment} again="at midnight" />
        ))}
      </div>
    </section>
  );
}
