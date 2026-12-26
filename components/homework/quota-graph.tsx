import { TriangleAlert } from "lucide-react";

import type { Quota } from "@/lib/homework/quota";

type Props = {
  name: string;
  quota: Quota;
  /** Where it was at each moment it changed, without the start and now. */
  steps?: { at: Date; used: number }[];
  /** "12 of 60 used, 48 left" */
  amount: (value: number) => string;
  moment: (date: Date) => string;
  /** "tomorrow", for when it starts over. */
  again: string;
};

const WIDTH = 100;
const HEIGHT = 40;

/** One limit: what was used so far, a dashed line to where this pace ends, and a line for the limit. The words say all of it too. */
export function QuotaGraph({ name, quota, steps, amount, moment, again }: Props) {
  const { limit, start, end, now, used, projected, runsOut, warning } = quota;
  const top = Math.max(limit * 1.15, used * 1.05);
  const x = (at: Date) => (Math.min(Math.max((at.getTime() - start.getTime()) / (end.getTime() - start.getTime()), 0), 1) * WIDTH).toFixed(2);
  const y = (value: number) => (HEIGHT - (value / top) * HEIGHT).toFixed(2);
  const line = steps ? `M0 ${HEIGHT} ${steps.map((step) => `H${x(step.at)} V${y(step.used)}`).join(" ")} H${x(now)}` : `M0 ${HEIGHT} L${x(now)} ${y(used)}`;
  const says =
    warning === "out"
      ? `That's all of it. It starts over ${again}.`
      : warning === "close"
        ? `You're close to running out. It starts over ${again}.`
        : warning === "on-pace" && runsOut
          ? `At this pace it runs out around ${moment(runsOut)}. It starts over ${again}.`
          : null;
  return (
    <figure className="grid min-w-0 content-start gap-2 rounded-lg border border-border p-4">
      <figcaption>
        <p className="font-medium">{name}</p>
        <p className="text-sm text-muted-foreground">
          <strong className="font-semibold text-foreground">{amount(used)}</strong> of {amount(limit)} used, {amount(Math.max(limit - used, 0))} left
        </p>
      </figcaption>
      {used > 0 && (
        <div aria-hidden="true" className="grid gap-1 text-xs text-muted-foreground">
          <div className="relative h-24 border-b border-border">
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-hidden" fill="none">
              <line x1="0" x2={WIDTH} y1={y(limit)} y2={y(limit)} className="stroke-muted-foreground" strokeWidth="1.5" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
              <path d={line} className="stroke-chart-1" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              {warning !== "out" && <line x1={x(now)} y1={y(used)} x2={WIDTH} y2={y(projected)} className="stroke-chart-1" strokeWidth="2" strokeDasharray="2 4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
            </svg>
            <span className="absolute left-0 bg-background pr-1 leading-none" style={{ top: `${(Number(y(limit)) / HEIGHT) * 100}%`, transform: "translateY(-50%)" }}>
              Limit {amount(limit)}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span>{moment(start)}</span>
            {warning !== "out" && <span>Dotted: at this pace</span>}
            <span>{moment(end)}</span>
          </div>
        </div>
      )}
      {says && (
        <p className="flex items-start gap-2 text-sm font-medium">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> {says}
        </p>
      )}
    </figure>
  );
}
