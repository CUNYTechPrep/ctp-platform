import { BadgePicture } from "@/components/ctp/fellow-badges";
import type { LadderStep } from "@/lib/badges/badges";
import { cn } from "@/lib/utils";

import { More } from "./card";

/** The levels in a row, with where someone is now. On a phone only their own level says what it means, and the others open. */
export function LevelLadder({ steps }: { steps: LadderStep[] }) {
  const own = steps.find(({ is }) => is === "here");
  return (
    <div className="grid gap-3">
      <ol aria-label="Levels" className="grid auto-cols-fr grid-flow-col gap-1 sm:gap-3">
        {steps.map(({ badge, name, about, is }) => {
          const here = is === "here";
          return (
            <li key={badge.label} aria-current={here ? "step" : undefined} className="flex min-w-0 flex-col items-center gap-2 text-center sm:gap-3">
              <div className="flex h-20 w-full items-center justify-center sm:h-28">
                <BadgePicture badge={badge} className={cn(here ? "size-16 ring-2 ring-primary ring-offset-2 ring-offset-card sm:size-24" : "size-12 sm:size-16", is === "ahead" && "opacity-45 grayscale")} />
              </div>
              <div className="grid gap-0.5">
                <p className="font-semibold">
                  {badge.label}
                  <span className="hidden sm:inline">, {name}</span>
                </p>
                <p className="hidden text-sm text-muted-foreground sm:block">{about}</p>
                {here && <p className="text-sm font-medium">You&apos;re here</p>}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="grid gap-2 sm:hidden">
        {own && (
          <p>
            <span className="font-semibold">{own.name}.</span> {own.about}
          </p>
        )}
        <More text="What the other levels mean">
          <dl className="grid gap-2">
            {steps.filter((step) => step !== own).map(({ badge, name, about }) => (
              <div key={badge.label}>
                <dt className="font-semibold">
                  {badge.label}, {name}
                </dt>
                <dd>{about}</dd>
              </div>
            ))}
          </dl>
        </More>
      </div>
    </div>
  );
}
