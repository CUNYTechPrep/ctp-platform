import { TriangleAlert } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { fitInWords, fitOf, type Backends } from "@/lib/ai/backends";

import { BACKENDS_PAGE } from "./answer-note";

/** The way to the accounts, with what's wrong there. */
export function AccountsLink({ backends }: { backends: Backends }) {
  const fits = backends.state === "ok" ? backends.backends.flatMap((backend) => fitOf(backend) ?? []) : [];
  return (
    <section aria-labelledby="model-accounts" className="mt-12 grid min-w-0 gap-3">
      <div>
        <h2 id="model-accounts" className="font-heading text-xl font-semibold">Model accounts</h2>
        <p className="max-w-prose text-muted-foreground">Where the money for the models comes from, how much there is each month, and what uses which account.</p>
      </div>
      {fits.length > 0 && (
        <ul className="grid gap-2 text-sm font-medium">
          {fits.map((fit) => (
            <li key={fit.backend} className="flex items-start gap-2">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> {fitInWords(fit)}
            </li>
          ))}
        </ul>
      )}
      <div>
        <Button asChild variant="outline">
          <Link href={BACKENDS_PAGE}>Open model accounts</Link>
        </Button>
      </div>
    </section>
  );
}
