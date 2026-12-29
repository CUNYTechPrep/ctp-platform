import { BadgePicture } from "@/components/ctp/fellow-badges";
import type { LadderStep } from "@/lib/badges/badges";
import { cn } from "@/lib/utils";

/** The levels in a row, or under each other on a phone, with where someone is now. */
export function LevelLadder({ steps }: { steps: LadderStep[] }) {
  return (
    <ol aria-label="Levels" className="grid gap-4 sm:auto-cols-fr sm:grid-flow-col sm:gap-3">
      {steps.map(({ badge, name, about, is }) => {
        const here = is === "here";
        return (
          <li key={badge.label} aria-current={here ? "step" : undefined} className="flex items-center gap-4 sm:flex-col sm:gap-3 sm:text-center">
            <div className="flex size-20 shrink-0 items-center justify-center sm:h-28 sm:w-full">
              <BadgePicture badge={badge} className={cn(here ? "size-20 ring-2 ring-primary ring-offset-2 ring-offset-card sm:size-24" : "size-14 sm:size-16", is === "ahead" && "opacity-45 grayscale")} />
            </div>
            <div className="grid gap-0.5">
              <p className="font-semibold">
                {badge.label}, {name}
              </p>
              <p className="text-sm text-muted-foreground">{about}</p>
              {here && <p className="text-sm font-medium">You&apos;re here</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
