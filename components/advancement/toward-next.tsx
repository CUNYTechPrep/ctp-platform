import { Check, CircleDashed } from "lucide-react";

import { levelLabel } from "@/lib/badges/badges";
import type { TowardNext } from "@/lib/badges/toward";
import { DIMENSIONS } from "@/lib/homework/entry";
import { weeksInWords } from "@/lib/team-badges/board";

const nameOf = (part: string) => DIMENSIONS.find(({ id }) => id === part)?.name ?? part;

/** Which of the four parts have accepted evidence at the next level, for whoever decides. It counts, and doesn't say that someone should move. */
export function TowardNextLevel({ toward: { level, next, parts, without, waits, noLevel }, name }: { toward: TowardNext; name: string }) {
  return (
    <section aria-label="Accepted evidence" className="grid gap-3">
      <h3 className="font-heading text-lg font-semibold">{next ? `Accepted at ${levelLabel(next)} or higher` : `${name} is at the last level`}</h3>
      {next && (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {parts.map(({ id, week }) => (
            <li key={id} className="flex items-start gap-2 rounded-lg border border-border px-3 py-2">
              {week ? <Check className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" /> : <CircleDashed className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />}
              <span className="grid">
                <span className="font-semibold">{nameOf(id)}</span>
                <span className="text-sm text-muted-foreground">{week ? `Week ${week}` : "Not yet"}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {without.length > 0 && (
        <p>
          Nothing accepted at {levelLabel(level)} or higher in {without.map(weeksInWords).join(", or in ")}.{waits && next && ` ${levelLabel(next)} waits until they show ${levelLabel(level)} again.`}
        </p>
      )}
      {noLevel.length > 0 && (
        <p>
          {noLevel.length === 1 ? "1 accepted part has" : `${noLevel.length} accepted parts have`} no level yet, so {noLevel.length === 1 ? "it doesn't" : "they don't"} count here: {noLevel.map(({ id, week }) => `${nameOf(id)} in Week ${week}`).join(", ")}. Pick one under each.
        </p>
      )}
    </section>
  );
}
