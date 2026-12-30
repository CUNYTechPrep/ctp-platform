import type { ReactNode } from "react";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

/**
 * The colors of a graph with parts, in the order they're stacked. Colors that touch are easy
 * to tell apart in light and dark, also for people who don't see every color. The gray one is
 * for "everything else".
 */
export const PART_COLORS = ["bg-chart-2", "bg-chart-1", "bg-chart-5", "bg-chart-4", "bg-chart-3", "bg-muted-foreground", "bg-foreground"] as const;

/** Up to seven, always in the same order, also when one has nothing. Its place decides its color. */
export type Part = { id: string; name: string };
export type Day = { /** Like 2027-03-01. */ day: string; values: Partial<Record<string, number>>; /** Something that happened that day, in a few words. Say what marks are with `markName`. */ mark?: string };

const number = (value: number) => Math.round(value).toLocaleString("en-US");
const short = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
export const dayInWords = (day: string) => DAY.format(new Date(`${day}T00:00:00Z`));

/** The parts that have something, with their colors. */
export const usedParts = (parts: readonly Part[], values: Day["values"]) => parts.flatMap(({ id, name }, index) => (values[id] ? [{ id, name, color: PART_COLORS[index] ?? "bg-muted-foreground", value: values[id] }] : []));
const sum = (values: Day["values"]) => Object.values(values).reduce<number>((all, value) => all + (value ?? 0), 0);

const Mark = ({ className = "" }: { className?: string }) => <span aria-hidden="true" className={`size-2 rotate-45 bg-foreground ${className}`} />;

/** Which color is what. Only the ones that are in the graph. */
export function PartLegend({ parts, shown, markName }: { parts: readonly Part[]; shown: readonly string[]; /** What a mark on a day means. */ markName?: string }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {parts.map(({ id, name }, index) =>
        shown.includes(id) ? (
          <li key={id} className="flex items-center gap-2">
            <span aria-hidden="true" className={`size-3 rounded-sm ${PART_COLORS[index] ?? "bg-muted-foreground"}`} />
            {name}
          </li>
        ) : null,
      )}
      {markName && (
        <li className="flex items-center gap-2">
          <Mark />
          {markName}
        </li>
      )}
    </ul>
  );
}

/** The first of 1, 2 or 5 with zeros behind it that's not under the highest day. */
function topOfAxis(most: number): number {
  const step = 10 ** Math.floor(Math.log10(Math.max(most, 1)));
  return [1, 2, 5, 10].map((times) => times * step).find((top) => top >= most)!;
}

/** How much there was each day, and of what. The table under it has every number, for people who can't use the picture. */
export function StackedDays({ parts, days, table, markName }: { parts: readonly Part[]; days: Day[]; /** What the marks on days mean, like "Price changed". */ markName?: string; /** Instead of the table with a column for each part. */ table?: ReactNode }) {
  const top = topOfAxis(Math.max(...days.map(({ values }) => sum(values)), 0));
  const shown = parts.filter(({ id }) => days.some(({ values }) => values[id]));
  if (shown.length === 0) return <p className="text-muted-foreground">Nothing yet.</p>;
  return (
    <div className="grid min-w-0 gap-2">
      <PartLegend parts={parts} shown={shown.map(({ id }) => id)} markName={days.some(({ mark }) => mark) ? markName : undefined} />
      <div aria-hidden="true" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 pt-1 text-xs text-muted-foreground">
        <div className="flex h-48 flex-col justify-between text-right tabular-nums">
          {[top, top / 2, 0].map((tick) => (
            <span key={tick} className="h-0 -translate-y-1.5 leading-none">
              {short.format(tick)}
            </span>
          ))}
        </div>
        <div className="relative h-48 border-b border-border">
          <div className="absolute inset-x-0 top-0 border-t border-border" />
          <div className="absolute inset-x-0 top-1/2 border-t border-border" />
          <div className="absolute inset-0 flex">
            {days.map(({ day, values, mark }, index) => (
              <div key={day} className="group relative flex h-full min-w-0 flex-1 items-end justify-center px-px hover:bg-muted/60">
                <div className="flex w-full max-w-6 flex-col-reverse gap-0.5 overflow-hidden rounded-t-sm" style={{ height: `${(sum(values) / top) * 100}%` }}>
                  {usedParts(parts, values).map(({ id, color, value }) => (
                    <div key={id} className={`min-h-px basis-0 ${color}`} style={{ flexGrow: value }} />
                  ))}
                </div>
                {mark && <Mark className="absolute -bottom-1" />}
                <div className={`pointer-events-none absolute top-0 z-10 hidden rounded-md border border-border bg-popover px-2 py-1 text-sm whitespace-nowrap text-popover-foreground shadow-md group-hover:block ${index < days.length / 2 ? "left-0" : "right-0"}`}>
                  <strong>{number(sum(values))}</strong> {dayInWords(day)}
                  {usedParts(parts, values).map(({ id, name, color, value }) => (
                    <span key={id} className="flex items-center gap-2">
                      <span className={`h-0.5 w-3 ${color}`} />
                      <strong className="font-medium">{number(value)}</strong> {name}
                    </span>
                  ))}
                  {mark && <span className="block">{mark}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
        <span />
        <div className="mt-1 flex justify-between">
          <span>{dayInWords(days[0]!.day)}</span>
          <span>{dayInWords(days.at(-1)!.day)}</span>
        </div>
      </div>
      <details>
        <summary className="w-fit cursor-pointer text-sm font-medium">Show each day as a table</summary>
        <div className="mt-2">{table ?? <DaysTable parts={shown} days={days} markName={markName} />}</div>
      </details>
    </div>
  );
}

function DaysTable({ parts, days, markName }: { parts: readonly Part[]; days: Day[]; markName?: string }) {
  const marked = days.some(({ mark }) => mark);
  return (
    <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label="Each day" tabIndex={0}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Day</TableHead>
            {parts.map(({ id, name }) => (
              <TableHead key={id} scope="col" className="text-right">
                {name}
              </TableHead>
            ))}
            <TableHead scope="col" className="text-right">Total</TableHead>
            {marked && <TableHead scope="col">{markName}</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {days.filter(({ values, mark }) => mark || sum(values) > 0).reverse().map(({ day, values, mark }) => (
            <TableRow key={day}>
              <TableHead scope="row" className="text-foreground">{dayInWords(day)}</TableHead>
              {parts.map(({ id }) => (
                <TableCell key={id} className="text-right tabular-nums">
                  {number(values[id] ?? 0)}
                </TableCell>
              ))}
              <TableCell className="text-right font-medium tabular-nums">{number(sum(values))}</TableCell>
              {marked && <TableCell className="whitespace-nowrap">{mark}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
