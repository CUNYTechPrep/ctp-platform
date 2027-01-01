import { TriangleAlert } from "lucide-react";

import type { Nudge, PlanClashes } from "@/lib/team-plan/clashes";
import { shortDay } from "@/lib/team-plan/timeline";

import { Lines, LineText, Outside } from "./lines";

/** Two features that can't both be done in time, and three ways out. It stops nobody. */
export function PlanWarnings({ waits: { clashes, waits }, writes }: { waits: PlanClashes; /** The reader is on the team, so the advice is for them. */ writes: boolean }) {
  if (clashes.length === 0) return waits.length === 0 ? null : <Lines label="What waits for another team" of={waits} />;
  // One can wait for two others.
  const late = new Set(clashes.map(({ blocked }) => blocked.url)).size;
  return (
    <div role="group" aria-label="Features in each other's way" className="grid gap-3 rounded-lg border-2 border-chart-2 p-4">
      <p className="flex items-start gap-2 font-medium"><TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-chart-2" />{late === 1 ? "One feature can't be done in time like this" : `${late} features can't be done in time like this`}</p>
      <ul className="grid gap-3">
        {clashes.map(({ line, blocked, by }) => (
          <li key={line.id} className="grid gap-1 wrap-anywhere">
            <span><LineText parts={line.parts} /></span>
            {writes && (
              <details>
                <summary className="w-fit cursor-pointer text-link underline underline-offset-4">Three ways out</summary>
                <ol className="mt-2 grid list-decimal gap-1 pl-5">
                  <li>Do the first part early: {by.team ? `ask ${by.team} to give` : "give"} <Outside href={by.url}>{by.title}</Outside> an earlier milestone on GitHub.</li>
                  <li>Agree on how the two parts fit together, and use sample data until it&apos;s done. Then both can start.</li>
                  <li>{blocked.team ? `Ask ${blocked.team} to leave` : "Leave"} <Outside href={blocked.url}>{blocked.title}</Outside> for later: take off its milestone on GitHub, and it goes to the Backlog.</li>
                </ol>
              </details>
            )}
          </li>
        ))}
      </ul>
      {waits.length > 0 && <Lines of={waits} />}
    </div>
  );
}

/** A large feature often hides two. Asking is all it does. */
export const SplitLarge = ({ features }: { features: readonly { number: number; title: string; url: string }[] }) => (
  <div className="grid gap-1 rounded-lg bg-muted p-4 wrap-anywhere">
    <p className="font-medium">{features.length === 1 ? "One feature is large. Can you split it?" : `${features.length} features are large. Can you split them?`}</p>
    <p>{features.map(({ number, title, url }, at) => <span key={number}>{at > 0 && ", "}<Outside href={url}>{title}</Outside></span>)}. Two smaller ones are easier to review, and one can be done early.</p>
  </div>
);

/** Everything is due at the last class. One question, and it's gone once a feature is due earlier. */
export const PlanNudge = ({ nudge: { all, by, first } }: { nudge: Nudge }) => (
  <p className="rounded-lg bg-muted p-4 wrap-anywhere">
    <span className="font-medium">Everything is due {shortDay(all)}. Which one could be done by {shortDay(by)}?</span>{" "}
    {first.waitedFor ? <>Something waits for <Outside href={first.url}>{first.title}</Outside>, so start with that one.</> : <>Maybe <Outside href={first.url}>{first.title}</Outside>. Change its week on GitHub.</>}
  </p>
);
