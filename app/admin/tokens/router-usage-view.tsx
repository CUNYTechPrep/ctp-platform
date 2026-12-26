import { sumUsed, total, type Period, type Used } from "@/lib/ai/tokens";
import type { KeyHolder } from "@/lib/ai/router-keys";
import type { RouterUsage, RouterUsageRow } from "@/lib/ai/router-usage";

import { Section, UsedTable } from "./tokens-view";

const NOBODY = "Not linked to anyone";

/** One line for everything with the same id, the biggest first. */
function lines(rows: RouterUsageRow[], line: (row: RouterUsageRow) => { key: string; name: string; more?: string }) {
  const groups = new Map<string, { key: string; name: string; more?: string; all: Used[] }>();
  for (const row of rows) {
    const { key, ...rest } = line(row);
    const group = groups.get(key) ?? { key, ...rest, all: [] };
    group.all.push(row.used);
    groups.set(key, group);
  }
  return [...groups.values()].map(({ all, ...rest }) => ({ ...rest, used: sumUsed(all) })).sort((a, b) => total(b.used) - total(a.used));
}

/** Every request through the classroom router: with fellows' own keys, and the platform's. */
export function RouterUsageView({ usage, people, period }: { usage: RouterUsage; people: KeyHolder[]; period: Period }) {
  const body =
    usage.state === "off"
      ? "These numbers aren't set up yet. They need the address and a token of the classroom router."
      : usage.state === "unavailable"
        ? "The classroom router didn't answer, so these numbers aren't available. Try again in a minute."
        : usage.rows.length === 0
          ? `No key used any tokens in the last ${period} days.`
          : `What all keys used in the last ${period} days, the platform's own too. The cached numbers come from the company that runs each model, and some don't report them.`;
  const holders = new Map(people.flatMap((person) => person.keys.map((key) => [key, person] as const)));
  const rows = usage.state === "ok" ? usage.rows : [];
  return (
    <div className="mt-12">
      <Section title="Every key" body={body}>
        {rows.length > 0 && (
          <>
            {usage.state === "ok" && usage.more && <p className="text-sm text-muted-foreground">There was too much for one answer, so the smallest ones are missing here.</p>}
            <UsedTable label="Tokens for all keys together" first="Together" people={false} bars={false} rows={[{ key: "all", name: "All keys", used: sumUsed(rows.map(({ used }) => used)) }]} />
            <UsedTable label="Tokens for each model" first="Model" people={false} rows={lines(rows, ({ model }) => ({ key: model, name: model }))} />
            <UsedTable label="Tokens for each person's keys" first="Whose keys" people={false} rows={lines(rows, ({ keyId }) => ({ key: holders.get(keyId)?.id ?? "", name: holders.get(keyId)?.name ?? NOBODY }))} />
            <details>
              <summary className="w-fit cursor-pointer rounded-sm text-sm text-muted-foreground">Show each key</summary>
              <div className="pt-3">
                <UsedTable label="Tokens for each key" first="Key" people={false} rows={lines(rows, ({ keyId, keyName }) => ({ key: keyId, name: keyName, more: holders.get(keyId)?.name ?? NOBODY }))} />
              </div>
            </details>
          </>
        )}
      </Section>
    </div>
  );
}
