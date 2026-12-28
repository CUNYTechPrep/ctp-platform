import Link from "next/link";
import { useId, type ReactNode } from "react";

import { DashboardCards } from "@/components/ctp/dashboard-card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { LoadedCard } from "@/lib/platform/run";

export type Group = { title: string; /** The feature's own view. */ href?: string; cards: LoadedCard[] };

function CardGroup({ title, href, cards }: Group): ReactNode {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className="font-heading text-xl font-semibold">{title}</h2>
        {href && <Link href={href} className="text-sm font-medium underline underline-offset-4">Open the {title.toLowerCase()} view</Link>}
      </div>
      <DashboardCards cards={cards} />
    </section>
  );
}

/** What's failing, slow and used, and then the cards of each feature. */
export function PlatformView({ groups, cloudflare = false }: { groups: readonly Group[]; /** For whoever may have an account there. */ cloudflare?: boolean }) {
  const sample = groups.some(({ cards }) => cards.some(({ result }) => result.state === "ok" && result.sample));
  return (
    <>
      {sample && (
        <Alert>
          <AlertDescription>Some of this is sample data. Requests and problems are only counted on a deployed site. A card with made-up numbers says so.</AlertDescription>
        </Alert>
      )}
      {groups.map((group) => <CardGroup key={group.title} {...group} />)}
      {cloudflare && (
        <p className="text-muted-foreground">
          For one error, one request, and how the servers do, open{" "}
          <a href="https://dash.cloudflare.com/?to=/:account/workers-and-pages" className="font-medium underline underline-offset-4">Cloudflare&apos;s dashboard</a>.
        </p>
      )}
    </>
  );
}
