import Link from "next/link";
import { useId, type ReactNode } from "react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { dayInWords, PartLegend, StackedDays, usedParts, type Part } from "@/components/ctp/stacked-days";
import { FilterLinks } from "@/components/homework/filter-links";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PERIODS, TOKEN_FEATURES, total, type PerFeature, type Period, type PlatformTokens, type TokenFeature, type Used } from "@/lib/ai/tokens";
import { NO_NAME } from "@/lib/profiles/name";

const number = (value: number) => Math.round(value).toLocaleString("en-US");
/** In the order they're stacked (components/ctp/stacked-days.tsx). */
const KINDS: Part[] = (["FEEDBACK", "INTERVIEWER", "HINTS", "DRAWING", "LOG", "TRYING"] as const satisfies readonly TokenFeature[]).map((id) => ({ id, name: TOKEN_FEATURES[id] }));
/** Null is not reported, which isn't the same as nothing. */
const reported = (value: number | null) => (value === null ? "Not reported" : number(value));
const cachedShare = ({ tokensCached, cachedOf }: Used) => (tokensCached === null || cachedOf === 0 ? null : `${Math.round((tokensCached / cachedOf) * 100)}%`);
const inWords = (features: PerFeature) => usedParts(KINDS, features).map(({ name, value }) => `${name} ${number(value)}`).join(", ");

function Tile({ label, value, more }: { label: string; value: string; more?: string }) {
  return (
    <div className="rounded-lg border border-border p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-heading text-2xl font-semibold">{value}</dd>
      {more && <dd className="text-sm text-muted-foreground">{more}</dd>}
    </div>
  );
}

export function Section({ title, body, children }: { title: string; body?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid min-w-0 grid-cols-1 gap-3">
      <div>
        <h2 id={id} className="font-heading text-xl font-semibold">{title}</h2>
        {body && <p className="text-muted-foreground">{body}</p>}
      </div>
      {children}
    </section>
  );
}

/** Rows with what each used. The bar is the share of the biggest one, and the numbers say the same. */
export function UsedTable({ label, first, rows, bars = true, people = true }: { label: string; first: string; rows: { key: string; name: string; more?: string; used: Used; /** Splits the bar. */ features?: PerFeature }[]; bars?: boolean; people?: boolean }) {
  const most = Math.max(...rows.map(({ used }) => total(used)), 1);
  return (
    <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label={label} tabIndex={0}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{first}</TableHead>
            <TableHead scope="col" className="text-right">Tokens</TableHead>
            <TableHead scope="col" className="text-right">In</TableHead>
            <TableHead scope="col" className="text-right">Read from cache</TableHead>
            <TableHead scope="col" className="text-right">Put in cache</TableHead>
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
              {people && <TableCell className="text-right tabular-nums">{number(used.people)}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Every day with something in it, the newest first. */
const DaysTable = ({ days }: { days: PlatformTokens["days"] }) => (
  <UsedTable label="Tokens for each day" first="Day" bars={false} rows={days.filter(({ used }) => used.requests > 0).reverse().map(({ day, used, features }) => ({ key: day, name: dayInWords(day), used, features }))} />
);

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
          <dl className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Tile label="Tokens" value={number(total(all))} more={`${number(all.tokensIn)} in, ${number(all.tokensOut)} out`} />
            <Tile label="Read from cache" value={cachedShare(all) ?? "Not reported"} more={all.tokensCached === null ? undefined : `${number(all.tokensCached)} of the ${number(all.cachedOf)} tokens in that came with a count`} />
            <Tile label="Requests" value={number(all.requests)} />
            <Tile label="Tokens a request" value={number(total(all) / all.requests)} />
            <Tile label="People" value={number(all.people)} more={`${number(total(all) / all.people)} tokens each`} />
          </dl>
          <Section title="Each day" body="Tokens in and out together, by the day in New York.">
            <StackedDays parts={KINDS} days={days.map(({ day, features }) => ({ day, values: features }))} table={<DaysTable days={days} />} />
          </Section>
          <Section title="What it was for">
            <UsedTable label="Tokens for each kind of help" first="Kind of help" rows={features.map(({ feature, used }) => ({ key: feature, name: TOKEN_FEATURES[feature], used }))} />
          </Section>
          <Section title="Homework">
            <PartLegend parts={KINDS} shown={features.map(({ feature }) => feature)} />
            <UsedTable label="Tokens for each piece of homework" first="Homework" rows={items.map(({ itemId, title, week, used, features }) => ({ key: itemId, name: title, more: `Week ${week}`, used, features }))} />
          </Section>
          <Section title="Who used the most" body="Up to ten people. Using a lot isn't wrong, and the daily limits still hold.">
            <UsedTable label="Tokens for each person" first="Name" people={false} rows={people.map(({ userId, name, used }) => ({ key: userId, name: name ?? NO_NAME, used }))} />
          </Section>
          <p className="text-sm text-muted-foreground">Claude can keep instructions for 5 minutes. A token read from that cache costs a tenth of another token in, and one put there costs a quarter more. Claude reports both numbers with each reply. &ldquo;Not reported&rdquo; is a reply without them, like every older one, and the share leaves those out.</p>
          <p className="text-sm text-muted-foreground">A message that got no answer isn&apos;t saved, so its tokens are missing here. The bill from the provider can be a little higher.</p>
        </>
      )}
    </div>
  );
}
