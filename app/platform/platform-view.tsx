import Link from "next/link";
import { useId, type ReactNode } from "react";

import { DashboardCards } from "@/components/ctp/dashboard-card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { LoadedCard } from "@/lib/platform/run";

export type Group = { title: string; /** The feature's own view. */ href?: string; cards: LoadedCard[] };

function CardGroup({ title, href, cards, worker }: Group & { worker: string | null }): ReactNode {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className="font-heading text-xl font-semibold">{title}</h2>
        {href && <Link href={href} className="text-sm font-medium underline underline-offset-4">Open the {title.toLowerCase()} view</Link>}
      </div>
      <DashboardCards cards={cards} worker={worker} />
    </section>
  );
}

/** What's failing, slow and used, and then the cards of each feature. */
export function PlatformView({ groups, worker, cloudflare = false }: { groups: readonly Group[]; /** The name of this site's Worker in Cloudflare. Null on your own computer. */ worker: string | null; /** For whoever may have an account there. */ cloudflare?: boolean }) {
  const sample = groups.some(({ cards }) => cards.some(({ result }) => result.state === "ok" && result.sample));
  const linked = worker !== null && groups.some(({ cards }) => cards.some(({ result }) => result.state === "ok" && !result.sample && (result.value.kind === "list" || result.value.kind === "speeds") && result.value.rows.some(({ log }) => log)));
  return (
    <>
      {sample && (
        <Alert>
          <AlertDescription>Some of this is sample data. Requests and problems are only counted on a deployed site. A card with made-up numbers says so, and has nothing to open in Cloudflare.</AlertDescription>
        </Alert>
      )}
      {linked && <p className="max-w-prose text-muted-foreground">The name of a page, a change or a problem opens Cloudflare&apos;s logs in a new tab, and copies the search for it. You need a Cloudflare sign-in with access to CTP&apos;s account. The logs have what went wrong in the last seven days, and nothing about requests that went well.</p>}
      {groups.map((group) => <CardGroup key={group.title} {...group} worker={worker} />)}
      {cloudflare && (
        <p className="text-muted-foreground">
          For one error, one request, and how the servers do, open{" "}
          <a href="https://dash.cloudflare.com/?to=/:account/workers-and-pages" className="font-medium underline underline-offset-4">Cloudflare&apos;s dashboard</a>.
        </p>
      )}
    </>
  );
}
