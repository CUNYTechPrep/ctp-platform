import { burndownWords, type Burndown as Data } from "@/lib/team-plan/sprint";

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
const [WIDTH, HEIGHT] = [100, 40];

/** What a point is, next to every total of points. */
export const SizeKey = () => <p className="text-sm text-muted-foreground">A small feature is 1 point, a medium one 2 and a large one 4. Without a size label it counts as medium.</p>;
/** Points left in a sprint, next to a straight line from all of them to none. The sentence above it says the same. */
export function Burndown({ data }: { data: Data }) {
  const { from, until, to, total, steps, days, left } = data;
  const across = (at: Date) => ((at.getTime() - from.getTime()) / (until.getTime() - from.getTime())) * WIDTH;
  const up = (value: number) => HEIGHT - (value / total) * HEIGHT;
  const line = `M0 ${up(steps[0]!.left)} ${steps.slice(1).map((step) => `H${across(step.at).toFixed(2)} V${up(step.left).toFixed(2)}`).join(" ")} H${across(to).toFixed(2)}`;
  const pace = (at: Date) => Math.round((total * (100 - across(at))) / 10) / 10;
  return (
    <figure className="grid min-w-0 gap-3">
      <figcaption className="font-medium">{burndownWords(data)}</figcaption>
      <div aria-hidden="true" className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <div className="flex flex-col justify-between text-right leading-none tabular-nums">
          <span className="-translate-y-1/2">{total}</span>
          <span className="translate-y-1/2">0</span>
        </div>
        <div className="relative h-40 border-b border-l border-border">
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" fill="none">
            <line x1="0" y1="0" x2={WIDTH} y2={HEIGHT} className="stroke-muted-foreground" strokeWidth="1.5" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
            <path d={line} className="stroke-chart-1" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <span className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-chart-1" style={{ left: `${across(to)}%`, top: `${(up(left) / HEIGHT) * 100}%` }} />
          {days.map(({ at, left: then }) => (
            <span key={at.getTime()} title={`${DAY.format(at)}: ${then} points left, and ${pace(at)} on the line`} className="absolute inset-y-0 hover:bg-foreground/5" style={{ left: `${across(at)}%`, width: `${Math.min(across(new Date(at.getTime() + 24 * 60 * 60 * 1000)), 100) - across(at)}%` }} />
          ))}
        </div>
        <span />
        <div className="flex justify-between gap-2">
          <span>{DAY.format(from)}</span>
          <span>Last class, {DAY.format(until)}</span>
        </div>
      </div>
      <p aria-hidden="true" className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
        <span className="flex items-center gap-2"><span className="h-0.5 w-6 bg-chart-1" /> Points left</span>
        <span className="flex items-center gap-2"><span className="w-6 border-t-2 border-dashed border-muted-foreground" /> On pace to finish</span>
      </p>
      <SizeKey />
      <ol className="sr-only" aria-label="Points left at the end of each day">
        {days.map(({ at, left: then }) => <li key={at.getTime()}>{DAY.format(at)}: {then}</li>)}
      </ol>
    </figure>
  );
}
