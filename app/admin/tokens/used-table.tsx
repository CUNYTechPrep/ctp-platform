import { ArrowDown, ArrowUp } from "lucide-react";
import Link from "next/link";
import { useId, type ReactNode } from "react";

import { usedParts, type Part } from "@/components/ctp/stacked-days";
import { FilterLinks } from "@/components/homework/filter-links";
import { cn } from "@/lib/utils";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PERIODS, TOKEN_FEATURES, total, type PerFeature, type Period, type TokenFeature, type Used } from "@/lib/ai/tokens";
import type { UsageColumn } from "@/lib/ai/usage-table";

export const number = (value: number) => Math.round(value).toLocaleString("en-US");
/** In the order they're stacked (components/ctp/stacked-days.tsx). */
export const KINDS: Part[] = (["FEEDBACK", "INTERVIEWER", "HINTS", "DRAWING", "LOG", "TRYING", "BRAINSTORM"] as const satisfies readonly TokenFeature[]).map((id) => ({ id, name: TOKEN_FEATURES[id] }));
/** Null is not reported, which isn't the same as nothing. */
const reported = (value: number | null) => (value === null ? "Not reported" : number(value));
export const cachedShare = ({ tokensCached, cachedOf }: Used) => (tokensCached === null || cachedOf === 0 ? null : `${Math.round((tokensCached / cachedOf) * 100)}%`);
const inWords = (features: PerFeature) => usedParts(KINDS, features).map(({ name, value }) => `${name} ${number(value)}`).join(", ");

export function Tile({ label, value, more }: { label: string; value: string; more?: string }) {
  return (
    <div className="rounded-lg border border-border p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-heading text-2xl font-semibold">{value}</dd>
      {more && <dd className="text-sm text-muted-foreground">{more}</dd>}
    </div>
  );
}

export function Section({ title, body, under = false, children }: { title: string; body?: string; /** Part of a section with a heading of its own. */ under?: boolean; children: ReactNode }) {
  const id = useId();
  const Heading = under ? "h3" : "h2";
  return (
    <section aria-labelledby={id} className="grid min-w-0 grid-cols-1 gap-3">
      <div>
        <Heading id={id} className={cn("font-heading font-semibold", under ? "text-lg" : "text-xl")}>{title}</Heading>
        {body && <p className="text-muted-foreground">{body}</p>}
      </div>
      {children}
    </section>
  );
}

const COLUMNS = { tokens: "Tokens", in: "In", cached: "Read from cache", stored: "Put in cache", out: "Out", requests: "Requests" } as const;
export type Sorting = { column: UsageColumn; order: "asc" | "desc"; href: (column: UsageColumn) => string };

/** A heading that sorts by its column when someone presses it. */
function Heading({ column, text, sorting, right = false }: { column: UsageColumn; text: string; sorting?: Sorting; right?: boolean }) {
  const order = sorting?.column === column ? sorting.order : null;
  const Arrow = order === "asc" ? ArrowUp : ArrowDown;
  return (
    <TableHead scope="col" className={right ? "text-right" : undefined} aria-sort={order ? (order === "asc" ? "ascending" : "descending") : undefined}>
      {sorting ? (
        <Link scroll={false} href={sorting.href(column)} className="inline-flex items-center gap-1 rounded-sm underline-offset-4 hover:underline">
          {text}
          {order && <Arrow aria-hidden="true" className="size-3.5" />}
        </Link>
      ) : (
        text
      )}
    </TableHead>
  );
}

/** Rows with what each used. The bar is the share of the biggest one, and the numbers say the same. */
export function UsedTable({ label, first, rows, bars = true, people = true, sorting }: { label: string; first: string; rows: { key: string; name: string; more?: string; /** What's in it. */ href?: string; used: Used; /** Splits the bar. */ features?: PerFeature }[]; bars?: boolean; people?: boolean; /** Makes the headings links. */ sorting?: Sorting }) {
  const most = Math.max(...rows.map(({ used }) => total(used)), 1);
  return (
    <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label={label} tabIndex={0}>
      <Table>
        <TableHeader>
          <TableRow>
            <Heading column="name" text={first} sorting={sorting} />
            {(Object.keys(COLUMNS) as (keyof typeof COLUMNS)[]).map((column) => (
              <Heading key={column} column={column} text={COLUMNS[column]} sorting={sorting} right />
            ))}
            {people && <TableHead scope="col" className="text-right">People</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ key, name, more, href, used, features }) => (
            <TableRow key={key}>
              <TableHead scope="row" className="h-auto min-w-48 py-2 whitespace-normal text-foreground">
                {href ? (
                  <Link scroll={false} href={href} className="text-link underline underline-offset-4">{name}</Link>
                ) : (
                  name
                )}
                {more && <span className="block text-sm font-normal text-muted-foreground">{more}</span>}
                {bars && (
                  <span aria-hidden="true" className="my-1 flex h-3 gap-0.5 overflow-hidden rounded-r-sm" style={{ width: `${(total(used) / most) * 100}%` }}>
                    {(features ? usedParts(KINDS, features) : (usedParts(KINDS, { [key]: 1 })[0] ? usedParts(KINDS, { [key]: 1 }) : [{ id: key, color: "bg-chart-1", value: 1 }])).map(({ id, color, value }) => (
                      <span key={id} className={`min-w-px basis-0 ${color}`} style={{ flexGrow: value }} />
                    ))}
                  </span>
                )}
                {features && <span className="block text-sm font-normal text-muted-foreground">{inWords(features)}</span>}
              </TableHead>
              <TableCell className="text-right font-medium tabular-nums">{number(total(used))}</TableCell>
              <TableCell className="text-right tabular-nums">{number(used.tokensIn)}</TableCell>
              <TableCell className="text-right whitespace-nowrap tabular-nums">
                {reported(used.tokensCached)}
                {cachedShare(used) && <span className="text-muted-foreground"> ({cachedShare(used)})</span>}
              </TableCell>
              <TableCell className="text-right whitespace-nowrap tabular-nums">{reported(used.tokensStored)}</TableCell>
              <TableCell className="text-right tabular-nums">{number(used.tokensOut)}</TableCell>
              <TableCell className="text-right tabular-nums">{number(used.requests)}</TableCell>
              {people && <TableCell className="text-right tabular-nums">{used.people === 0 && used.requests > 0 ? "Not counted" : number(used.people)}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** The days a page counts. The other choices of the page stay in the link. */
export const PeriodLinks = ({ period, href }: { period: Period; href: (days: Period) => string }) => <FilterLinks label="Last" options={PERIODS.map((days) => ({ href: href(days), text: `${days} days`, current: days === period }))} />;

export const CACHE_NOTE = "Claude can keep instructions for 5 minutes. A token read from that cache costs a tenth of another token in, and one put there costs a quarter more.";

/** When there are no numbers from the classroom router, and why. */
export const RouterSays = ({ state }: { state: "off" | "unavailable" }) => (
  <p className="text-muted-foreground">{state === "off" ? "These numbers aren't set up yet. They need the address and a token of the classroom router." : "The classroom router didn't answer, so these numbers aren't available. Try again in a minute."}</p>
);
