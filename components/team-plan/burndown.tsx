import type { Left } from "@/lib/team-plan/plan";

/** Features left at each class: a column for each week so far, and room for the ones that are ahead. */
export function Burndown({ weeks }: { weeks: Left[] }) {
  const most = Math.max(1, ...weeks.map(({ left }) => left ?? 0));
  return (
    <figure className="grid min-w-0 gap-2">
      <figcaption className="text-sm font-medium">Features left at each class</figcaption>
      <ol className="grid h-36 grid-flow-col auto-cols-fr gap-0.5 sm:gap-1.5">
        {weeks.map(({ week, left }) => (
          <li key={week} title={left === null ? undefined : `Week ${week}: ${left} left`} className="grid min-w-0 grid-rows-[1fr_auto] gap-1 text-center text-xs">
            <span className="flex min-h-0 flex-col justify-end border-b border-border">
              {left !== null && (
                <>
                  <span className="tabular-nums">
                    {left}
                    <span className="sr-only"> left in </span>
                  </span>
                  <span aria-hidden="true" className="mx-auto w-full max-w-6 rounded-t bg-chart-1" style={{ height: `${(left / most) * 80}%` }} />
                </>
              )}
            </span>
            <span className="text-muted-foreground">
              <span className="sr-only">Week </span>
              {week}
              {left === null && <span className="sr-only">, still ahead</span>}
            </span>
          </li>
        ))}
      </ol>
      <p aria-hidden="true" className="text-center text-xs text-muted-foreground">Week</p>
    </figure>
  );
}
