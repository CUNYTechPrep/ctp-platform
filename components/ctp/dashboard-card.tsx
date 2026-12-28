import type { ReactNode } from "react";

import { CloudflareLink } from "@/components/ctp/cloudflare-link";
import { StackedDays } from "@/components/ctp/stacked-days";
import { Badge } from "@/components/ui/badge";
import { searchFor } from "@/lib/platform/cloudflare-logs";
import type { Shown } from "@/lib/platform/feature";
import type { Loaded, LoadedCard } from "@/lib/platform/run";
import { cn } from "@/lib/utils";

export const WHY_NOT = {
  off: "Not connected to Cloudflare here.",
  unavailable: "Cloudflare didn't answer. Try again later.",
  slow: "This took too long to load. Try again later.",
  failed: "This couldn't load. The log says why.",
} as const satisfies Record<Exclude<Loaded<unknown>["state"], "ok">, string>;

export const SampleBadge = () => <Badge variant="outline">Sample data</Badge>;

function Body({ shown, worker }: { shown: Shown; worker: string | null }): ReactNode {
  if (shown.kind === "days") return <StackedDays parts={shown.parts} days={shown.days} />;
  if (shown.kind === "number")
    return (
      <div>
        <p className="font-heading text-2xl font-semibold">{shown.value}</p>
        {shown.note && <p className="text-sm text-muted-foreground">{shown.note}</p>}
      </div>
    );
  if (shown.rows.length === 0) return <p className="text-muted-foreground">{shown.empty}</p>;
  return (
    <ul className="divide-y divide-border">
      {shown.rows.map(({ name, value, note, log }) => (
        <li key={name} className="flex items-baseline justify-between gap-4 py-2 first:pt-0 last:pb-0">
          <div className="min-w-0">
            {log && worker ? <CloudflareLink name={name} search={searchFor(worker, log)} /> : <p className="font-medium wrap-anywhere">{name}</p>}
            {note && <p className="text-sm text-muted-foreground">{note}</p>}
          </div>
          <p className="shrink-0 tabular-nums">{value}</p>
        </li>
      ))}
    </ul>
  );
}

/** One card of the platform dashboard: a number, a graph for each day or a list. It says so when its numbers are made up or can't be had. */
export function DashboardCard({ title, about, result, worker = null }: LoadedCard & { /** The name of the Worker in Cloudflare. Without it nothing links there. */ worker?: string | null }) {
  return (
    <article className={cn("grid min-w-0 content-start gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground", result.state === "ok" && result.value.kind === "days" && "md:col-span-2")}>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-heading font-semibold">{title}</h3>
          {result.state === "ok" && result.sample && <SampleBadge />}
        </div>
        {about && <p className="text-sm text-muted-foreground">{about}</p>}
      </div>
      {result.state === "ok" ? <Body shown={result.value} worker={result.sample ? null : worker} /> : <p className="text-muted-foreground">{WHY_NOT[result.state]}</p>}
    </article>
  );
}

export function DashboardCards({ cards, worker }: { cards: readonly LoadedCard[]; worker?: string | null }) {
  return <div className="grid gap-4 md:grid-cols-2">{cards.map((card) => <DashboardCard key={card.title} {...card} worker={worker} />)}</div>;
}
