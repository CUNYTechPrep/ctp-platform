import Link from "next/link";
import { useId, type ReactNode } from "react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { FilterLinks } from "@/components/homework/filter-links";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PERIODS, TOKEN_FEATURES, total, type PerFeature, type Period, type PlatformTokens, type TokenFeature, type Used } from "@/lib/ai/tokens";
import { NO_NAME } from "@/lib/profiles/name";

const number = (value: number) => Math.round(value).toLocaleString("en-US");
const short = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const dayInWords = (day: string) => DAY.format(new Date(`${day}T00:00:00Z`));

/** In the order they're stacked, so the ones that touch are easy to tell apart, also for people who don't see every color. */
const COLOURS = [
  ["FEEDBACK", "bg-chart-2"],
  ["INTERVIEWER", "bg-chart-1"],
  ["HINTS", "bg-chart-5"],
  ["DRAWING", "bg-chart-4"],
  ["LOG", "bg-chart-3"],
  ["TRYING", "bg-muted-foreground"],
] as const satisfies readonly (readonly [TokenFeature, string])[];
const partsOf = (features: PerFeature) => COLOURS.flatMap(([feature, colour]) => (features[feature] ? [{ feature, colour, tokens: features[feature] }] : []));
const inWords = (features: PerFeature) => partsOf(features).map(({ feature, tokens }) => `${TOKEN_FEATURES[feature]} ${number(tokens)}`).join(", ");

function Legend({ features }: { features: TokenFeature[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {COLOURS.filter(([feature]) => features.includes(feature)).map(([feature, colour]) => (
        <li key={feature} className="flex items-center gap-2">
          <span aria-hidden="true" className={`size-3 rounded-sm ${colour}`} />
          {TOKEN_FEATURES[feature]}
        </li>
      ))}
    </ul>
  );
}

/** The first of 1, 2 or 5 with zeros behind it that's not under the highest day. */
function topOfAxis(most: number): number {
  const step = 10 ** Math.floor(Math.log10(Math.max(most, 1)));
  return [1, 2, 5, 10].map((times) => times * step).find((top) => top >= most)!;
}

function Tile({ label, value, more }: { label: string; value: string; more?: string }) {
  return (
    <div className="rounded-lg border border-border p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-heading text-2xl font-semibold">{value}</dd>
      {more && <dd className="text-sm text-muted-foreground">{more}</dd>}
    </div>
  );
}

function Part({ title, body, children }: { title: string; body?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid min-w-0 gap-3">
      <div>
        <h2 id={id} className="font-heading text-xl font-semibold">{title}</h2>
        {body && <p className="text-muted-foreground">{body}</p>}
      </div>
      {children}
    </section>
  );
}

/** Rows with what each used. The bar is the share of the biggest one, and the numbers say the same. */
function UsedTable({ label, first, rows, bars = true, people = true }: { label: string; first: string; rows: { key: string; name: string; more?: string; used: Used; /** Splits the bar. */ features?: PerFeature }[]; bars?: boolean; people?: boolean }) {
  const most = Math.max(...rows.map(({ used }) => total(used)), 1);
  return (
    <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label={label} tabIndex={0}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{first}</TableHead>
            <TableHead scope="col" className="text-right">Tokens</TableHead>
            <TableHead scope="col" className="text-right">In</TableHead>
            <TableHead scope="col" className="text-right">Out</TableHead>
            <TableHead scope="col" className="text-right">Requests</TableHead>
            {people && <TableHead scope="col" className="text-right">People</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ key, name, more, used, features }) => (
            <TableRow key={key}>
              <TableHead scope="row" className="h-auto min-w-48 py-2 whitespace-normal text-foreground">
                {name}
                {more && <span className="block text-sm font-normal text-muted-foreground">{more}</span>}
                {bars && (
                  <span aria-hidden="true" className="my-1 flex h-3 gap-0.5 overflow-hidden rounded-r-sm" style={{ width: `${(total(used) / most) * 100}%` }}>
                    {(features ? partsOf(features) : [{ feature: key, colour: COLOURS.find(([feature]) => feature === key)?.[1] ?? "bg-chart-1", tokens: 1 }]).map(({ feature, colour, tokens }) => (
                      <span key={feature} className={`min-w-px basis-0 ${colour}`} style={{ flexGrow: tokens }} />
                    ))}
                  </span>
                )}
                {features && <span className="block text-sm font-normal text-muted-foreground">{inWords(features)}</span>}
              </TableHead>
              <TableCell className="text-right font-medium tabular-nums">{number(total(used))}</TableCell>
              <TableCell className="text-right tabular-nums">{number(used.tokensIn)}</TableCell>
              <TableCell className="text-right tabular-nums">{number(used.tokensOut)}</TableCell>
              <TableCell className="text-right tabular-nums">{number(used.requests)}</TableCell>
              {people && <TableCell className="text-right tabular-nums">{number(used.people)}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function DayChart({ days }: { days: PlatformTokens["days"] }) {
  const top = topOfAxis(Math.max(...days.map(({ used }) => total(used))));
  return (
    <div className="grid gap-2">
      {/* A picture of the table below it, which has every number. */}
      <div aria-hidden="true" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 text-xs text-muted-foreground">
        <div className="flex h-48 flex-col justify-between text-right tabular-nums">
          {[top, top / 2, 0].map((tick) => <span key={tick} className="h-0 leading-none -translate-y-1.5">{short.format(tick)}</span>)}
        </div>
        <div className="relative h-48 border-b border-border">
          <div className="absolute inset-x-0 top-0 border-t border-border" />
          <div className="absolute inset-x-0 top-1/2 border-t border-border" />
          <div className="absolute inset-0 flex">
            {days.map(({ day, used, features }, index) => (
              <div key={day} className="group relative flex h-full min-w-0 flex-1 items-end justify-center px-px hover:bg-muted/60">
                <div className="flex w-full max-w-6 flex-col-reverse gap-0.5 overflow-hidden rounded-t-sm" style={{ height: `${(total(used) / top) * 100}%` }}>
                  {partsOf(features).map(({ feature, colour, tokens }) => (
                    <div key={feature} className={`min-h-px basis-0 ${colour}`} style={{ flexGrow: tokens }} />
                  ))}
                </div>
                <div className={`pointer-events-none absolute top-0 z-10 hidden rounded-md border border-border bg-popover px-2 py-1 text-sm whitespace-nowrap text-popover-foreground shadow-md group-hover:block ${index < days.length / 2 ? "left-0" : "right-0"}`}>
                  <strong>{number(total(used))}</strong> {dayInWords(day)}
                  {partsOf(features).map(({ feature, colour, tokens }) => (
                    <span key={feature} className="flex items-center gap-2">
                      <span className={`h-0.5 w-3 ${colour}`} />
                      <strong className="font-medium">{number(tokens)}</strong> {TOKEN_FEATURES[feature]}
                    </span>
                  ))}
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
        <div className="mt-2">
          <UsedTable label="Tokens for each day" first="Day" bars={false} rows={days.filter(({ used }) => used.requests > 0).reverse().map(({ day, used, features }) => ({ key: day, name: dayInWords(day), used, features }))} />
        </div>
      </details>
    </div>
  );
}

export function TokensView({ tokens: { all, days, features, items, people }, period }: { tokens: PlatformTokens; period: Period }) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Tokens"
        description="What the help from Claude used. It counts tokens, never what anyone wrote."
        actions={
          <Button asChild variant="outline">
            <Link href="/admin">Back to admin</Link>
          </Button>
        }
      />
      <FilterLinks label="Last" options={PERIODS.map((count) => ({ href: `/admin/tokens?days=${count}`, text: `${count} days`, current: count === period }))} />
      {all.requests === 0 ? (
        <EmptyState title="Nothing used yet" body={`Nobody got a reply from Claude in the last ${period} days.`} />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Tile label="Tokens" value={number(total(all))} more={`${number(all.tokensIn)} in, ${number(all.tokensOut)} out`} />
            <Tile label="Requests" value={number(all.requests)} />
            <Tile label="Tokens a request" value={number(total(all) / all.requests)} />
            <Tile label="People" value={number(all.people)} more={`${number(total(all) / all.people)} tokens each`} />
          </dl>
          <Part title="Each day" body="Tokens in and out together, by the day in New York.">
            <Legend features={features.map(({ feature }) => feature)} />
            <DayChart days={days} />
          </Part>
          <Part title="What it was for">
            <UsedTable label="Tokens for each kind of help" first="Kind of help" rows={features.map(({ feature, used }) => ({ key: feature, name: TOKEN_FEATURES[feature], used }))} />
          </Part>
          <Part title="Homework">
            <Legend features={features.map(({ feature }) => feature)} />
            <UsedTable label="Tokens for each piece of homework" first="Homework" rows={items.map(({ itemId, title, week, used, features }) => ({ key: itemId, name: title, more: `Week ${week}`, used, features }))} />
          </Part>
          <Part title="Who used the most" body="Up to ten people. Using a lot isn't wrong, and the daily limits still hold.">
            <UsedTable label="Tokens for each person" first="Name" people={false} rows={people.map(({ userId, name, used }) => ({ key: userId, name: name ?? NO_NAME, used }))} />
          </Part>
          <p className="text-sm text-muted-foreground">A message that got no answer isn&apos;t saved, so its tokens are missing here. The bill from the provider can be a little higher.</p>
        </>
      )}
    </div>
  );
}
