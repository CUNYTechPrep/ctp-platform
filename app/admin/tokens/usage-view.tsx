import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/ctp/empty-state";
import { FilterLinks } from "@/components/homework/filter-links";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { KeyHolder } from "@/lib/ai/key-owner";
import type { RouterUsage } from "@/lib/ai/router-usage";
import { total } from "@/lib/ai/tokens";
import { groupHref, lineHref, openedFrom, sortHref, USAGE_GROUPS, usageHref, usageTable, type UsageFilters, type UsageGroup } from "@/lib/ai/usage-table";

import { CACHE_NOTE, cachedShare, number, PeriodLinks, RouterSays, Tile, UsedTable } from "./used-table";

const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
const TABLES: Record<UsageGroup, string> = { model: "Tokens for each model", person: "Tokens for each person's and team's keys", key: "Tokens for each key" };

const EVERY: Record<UsageGroup, string> = { model: "All models", person: "Everyone", key: "All keys" };

/** Every request through the classroom router: with fellows' own keys, and the platform's. */
export function UsageView({ usage, people, filters }: { usage: RouterUsage; people: KeyHolder[]; filters: UsageFilters }) {
  const { days, by, sort, order, model, person, key } = filters;
  const { choices, lines, all } = usageTable(usage.state === "ok" ? usage.rows : [], people, filters);
  const filtered = Boolean(model || person || key);
  const boxes = [
    { name: "model", label: "Model", every: EVERY.model, value: model, options: choices.models },
    { name: "person", label: "Person or team", every: EVERY.person, value: person, options: choices.people },
    { name: "key", label: "Key", every: EVERY.key, value: key, options: choices.keys },
  ];
  const from = openedFrom(filters);
  // The key is what's narrowest, and the name is there only when it was used in these days.
  const inside = boxes.flatMap(({ value, options }) => options.find((option) => value && option.value === value)?.text ?? []);
  return (
    <div className="grid grid-cols-1 gap-6">
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        <PeriodLinks period={days} href={(period) => usageHref({ ...filters, days: period })} />
        <FilterLinks label="For each" options={(Object.keys(USAGE_GROUPS) as UsageGroup[]).map((group) => ({ href: groupHref(filters, group), text: USAGE_GROUPS[group], current: group === by }))} />
      </div>
      {usage.state !== "ok" ? (
        <RouterSays state={usage.state} />
      ) : (
        <>
          {/* A new form for a new address, so the boxes always say what's in the table. */}
          <form key={usageHref(filters)} method="get" action="/admin/tokens/usage" role="search" aria-label="Usage" className="grid gap-4 rounded-lg border border-border bg-card p-4 sm:grid-cols-3">
            {Object.entries({ days, by, sort, order }).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            {boxes.map(({ name, label, every, value, options }) => (
              <div key={name} className="flex min-w-0 flex-col gap-2">
                <Label htmlFor={`usage-${name}`}>{label}</Label>
                <select id={`usage-${name}`} name={name} defaultValue={value} className={selectClass}>
                  <option value="">{every}</option>
                  {/* It stays picked, also in days when it used nothing. */}
                  {value && !options.some((option) => option.value === value) && <option value={value}>Nothing in these days</option>}
                  {options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.text}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <div className="flex flex-wrap gap-2 sm:col-span-3">
              <Button type="submit">Apply</Button>
              {filtered && (
                <Button asChild variant="ghost">
                  <Link href={usageHref({ ...filters, model: "", person: "", key: "" })}>Clear</Link>
                </Button>
              )}
            </div>
          </form>
          {from && (
            <div className="grid justify-items-start gap-2">
              <Link href={groupHref(filters, from)} className="inline-flex items-center gap-1.5 text-sm text-link underline underline-offset-4">
                <ArrowLeft aria-hidden="true" className="size-4" /> {EVERY[from]}
              </Link>
              {inside.length > 0 && <h2 className="font-heading text-xl font-semibold wrap-anywhere">{inside.join(", ")}</h2>}
            </div>
          )}
          {lines.length === 0 ? (
            <EmptyState title="Nothing used" body={filtered ? `Nothing in the last ${days} days matches. Try fewer filters.` : `No key used any tokens in the last ${days} days.`} />
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <Tile label="Tokens" value={number(total(all))} more={`${number(all.tokensIn)} in, ${number(all.tokensOut)} out`} />
                <Tile label="Read from cache" value={cachedShare(all) ?? "Not reported"} more={all.tokensCached === null ? undefined : `${number(all.tokensCached)} tokens`} />
                <Tile label="Put in cache" value={all.tokensStored === null ? "Not reported" : number(all.tokensStored)} />
                <Tile label="Requests" value={number(all.requests)} />
              </dl>
              {usage.more && <p className="text-sm text-muted-foreground">There was too much for one answer, so the smallest ones are missing here.</p>}
              <UsedTable label={TABLES[by]} first={USAGE_GROUPS[by]} people={false} rows={lines.map((line) => ({ ...line, href: lineHref(filters, line.key) }))} sorting={{ column: sort, order, href: (column) => sortHref(filters, column) }} />
              <p className="text-sm text-muted-foreground">{CACHE_NOTE} The company that runs a model reports both numbers. Some don&apos;t, and then it says &ldquo;Not reported&rdquo;, which isn&apos;t 0.</p>
            </>
          )}
        </>
      )}
    </div>
  );
}
