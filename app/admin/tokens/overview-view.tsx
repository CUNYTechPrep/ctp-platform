import { TriangleAlert } from "lucide-react";
import Link from "next/link";

import { StackedDays } from "@/components/ctp/stacked-days";
import { dollars, type CodeUse } from "@/lib/ai/code-use";
import { works } from "@/lib/ai/key-dates";
import { nearLimits } from "@/lib/ai/near-limit";
import { keyOwnerName, type KeyHolder } from "@/lib/ai/key-owner";
import type { RouterDays } from "@/lib/ai/router-usage";
import { total, type Period } from "@/lib/ai/tokens";
import { allTogether, graphOfDays } from "@/lib/ai/usage-days";
import { NOBODY } from "@/lib/ai/usage-table";

import { cachedShare, number, PeriodLinks, RouterSays, Section, Tile } from "./used-table";

/** What everything used, day by day, and the keys that need a look. */
export function OverviewView({ usage, use, seen = use, all: everyKey = true, called = "the keys you manage", people, period, now }: { usage: RouterDays; /** Every key, only for what they add up to. */ use: CodeUse; /** The keys the reader manages. Only these get a name. */ seen?: CodeUse; /** Whether that's every key. */ all?: boolean; /** What the reader's keys are called when it isn't every key. */ called?: string; people: KeyHolder[]; period: Period; now: Date }) {
  const rows = usage.state === "ok" ? usage.rows : [];
  const all = allTogether(rows);
  const near = nearLimits(seen, now);
  const holders = new Map(people.flatMap((person) => person.keys.map((key) => [key, keyOwnerName(person, key)] as const)));
  const code = use.state === "ok" ? use.keys : [];
  return (
    <div className="flex flex-col gap-8">
      <Section title="All keys together" body="Fellows' own keys, the keys of teams, and the platform's.">
        <PeriodLinks period={period} href={(days) => `/admin/tokens?days=${days}`} />
        {usage.state !== "ok" ? (
          <RouterSays state={usage.state} />
        ) : rows.length === 0 ? (
          <p className="text-muted-foreground">No key used any tokens in the last {period} days.</p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-4 lg:grid-cols-3">
              <Tile label="Tokens" value={number(total(all))} more={`${number(all.tokensIn)} in, ${number(all.tokensOut)} out`} />
              <Tile label="Read from cache" value={cachedShare(all) ?? "Not reported"} more={all.tokensCached === null ? undefined : `${number(all.tokensCached)} of the ${number(all.cachedOf)} tokens in that came with a count`} />
              <Tile label="Requests" value={number(all.requests)} />
            </dl>
            <h3 className="mt-3 font-heading text-base font-semibold">Each day</h3>
            <p className="text-sm text-muted-foreground">Tokens in and out together, by the day in UTC.</p>
            <StackedDays {...graphOfDays(rows, period, now)} />
          </>
        )}
      </Section>
      <Section title="This month">
        {use.state !== "ok" ? (
          <RouterSays state={use.state} />
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-4 lg:grid-cols-3">
              <Tile label="Claude Code" value={dollars(code.reduce((sum, { used }) => sum + used, 0))} more={`of ${dollars(code.reduce((sum, key) => sum + (works(key, now) ? key.limit : key.used), 0))} for all keys`} />
              <Tile label="Keys that work" value={number([...code, ...use.models].filter((key) => works(key, now)).length)} />
            </dl>
            <h3 className="mt-3 font-heading text-base font-semibold">Keys close to a limit</h3>
            {near.length === 0 ? (
              <p className="text-muted-foreground">{everyKey ? "No key is close to a limit." : `None of ${called} is close to a limit.`}</p>
            ) : (
              <ul aria-label="Keys close to a limit" className="divide-y divide-border rounded-lg border border-border">
                {near.map(({ id, keyId, keyName, part, amount, says }) => (
                  <li key={id} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                    <span className="min-w-0 wrap-anywhere">
                      <strong className="font-medium">{holders.get(keyId) ?? NOBODY.name}</strong>
                      <span className="block text-sm text-muted-foreground">Key {keyName}</span>
                    </span>
                    <span className="sm:text-right">
                      <span className="flex items-center gap-1.5 text-sm font-medium sm:justify-end">
                        <TriangleAlert aria-hidden="true" className="size-4 shrink-0" /> {says}
                      </span>
                      <span className="block text-sm text-muted-foreground tabular-nums">
                        {part}: {amount}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-sm">
              <Link href="/admin/tokens/keys" className="text-link underline underline-offset-4">{everyKey ? "See every key" : `See ${called}`}</Link>
            </p>
          </>
        )}
      </Section>
    </div>
  );
}
