import { TriangleAlert } from "lucide-react";
import Link from "next/link";

import type { NamedTrouble, TroubleKind } from "@/lib/ai/brought-trouble";

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" });

/** Backends of partners that don't work now, and what to do about each. Nothing when they all work. */
export function BackendTrouble({ troubles, words, hrefOf }: { troubles: readonly NamedTrouble[]; /** Said in the words for whoever looks. */ words: Record<TroubleKind, string>; hrefOf: (short: string) => string }) {
  if (troubles.length === 0) return null;
  return (
    <section aria-label="Needs attention">
      <ul className="grid gap-3">
        {troubles.map(({ short, name, kind, since }) => (
          <li key={short} className="flex items-start gap-3 rounded-lg border border-destructive/50 p-4 text-sm dark:border-destructive">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
            <div className="grid min-w-0 gap-1">
              <p className="font-medium break-words"><Link href={hrefOf(short)} className="text-link underline underline-offset-4">{name}</Link> doesn&apos;t work right now</p>
              <p className="max-w-prose">{words[kind]}{since && ` Since ${DAY.format(new Date(`${since}T00:00:00Z`))}.`}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
