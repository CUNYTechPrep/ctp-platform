import { TriangleAlert } from "lucide-react";

import { QuotaGraph } from "@/components/homework/quota-graph";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CodeKeyHolder } from "@/lib/ai/code-keys";
import { dayInUtc, dollars, monthQuota, type CodeSpend, type CodeUse } from "@/lib/ai/code-use";
import type { Quota } from "@/lib/homework/quota";

import { ChooseWho } from "./choose-who";

const inWords = ({ warning, runsOut }: Quota) => (warning === "out" ? "Used up" : warning === "close" ? "Close to running out" : warning === "on-pace" && runsOut ? `Runs out around ${dayInUtc(runsOut)}` : null);

/** What every Claude Code key spent this month, the ones nearest to their budget first. */
export function CodeUseView({ use, fellows, now }: { use: CodeUse; fellows: CodeKeyHolder[]; now: Date }) {
  return (
    <section aria-labelledby="code-use" className="mt-12 grid min-w-0 gap-4">
      <div>
        <h2 id="code-use" className="font-heading text-xl font-semibold">Claude Code this month</h2>
        <p className="text-muted-foreground">
          {use.state === "off"
            ? "These numbers aren't set up yet. They need the address and a token of the classroom router."
            : use.state === "unavailable"
              ? "The classroom router didn't answer, so these numbers aren't available. Try again in a minute."
              : use.keys.length === 0
                ? "The classroom router has no keys for Claude Code yet."
                : "In dollars, for each key. It can be a minute behind."}
        </p>
      </div>
      {use.state === "ok" && use.keys.length > 0 && <Keys keys={use.keys} fellows={fellows} now={now} />}
    </section>
  );
}

function Keys({ keys, fellows, now }: { keys: CodeSpend[]; fellows: CodeKeyHolder[]; now: Date }) {
  const sum = (part: "used" | "limit") => keys.reduce((all, key) => all + key[part], 0);
  const everyone = monthQuota({ used: sum("used"), limit: sum("limit") }, now);
  const rows = keys.map((key) => ({ key, quota: monthQuota(key, now), who: fellows.find(({ keyId }) => keyId === key.id) ?? null })).sort((a, b) => b.key.used / b.key.limit - a.key.used / a.key.limit);
  const free = fellows.filter(({ keyId }) => keyId === null);
  return (
    <>
      <div className="max-w-xl">
        <QuotaGraph name="Everyone together" quota={everyone} amount={dollars} moment={dayInUtc} again={`on ${dayInUtc(everyone.end)}`} />
      </div>
      <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label="Claude Code keys" tabIndex={0}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Fellow</TableHead>
              <TableHead scope="col" className="text-right">Used</TableHead>
              <TableHead scope="col" className="text-right">Left</TableHead>
              <TableHead scope="col" className="text-right">At this pace</TableHead>
              <TableHead scope="col"><span className="sr-only">Change</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ key, quota, who }) => {
              const warning = inWords(quota);
              return (
                <TableRow key={key.id}>
                  <TableHead scope="row" className="h-auto min-w-48 py-2 whitespace-normal text-foreground">
                    {who ? who.name : "Not linked to a fellow"}
                    <span aria-hidden="true" className="my-1 block h-2 overflow-hidden rounded-sm bg-muted">
                      <span className="block h-full rounded-r-sm bg-chart-1" style={{ width: `${Math.min(key.used / key.limit, 1) * 100}%` }} />
                    </span>
                    <span className="block text-sm font-normal text-muted-foreground">Key {key.name}</span>
                    {warning && (
                      <span className="flex items-center gap-1.5 text-sm font-medium">
                        <TriangleAlert aria-hidden="true" className="size-4 shrink-0" /> {warning}
                      </span>
                    )}
                  </TableHead>
                  <TableCell className="text-right tabular-nums"><strong className="font-medium">{dollars(key.used)}</strong> of {dollars(key.limit)}</TableCell>
                  <TableCell className="text-right tabular-nums">{dollars(Math.max(key.limit - key.used, 0))}</TableCell>
                  <TableCell className="text-right tabular-nums">{dollars(quota.warning === "out" ? quota.used : quota.projected)}</TableCell>
                  <TableCell className="text-right">
                    <ChooseWho keyId={key.id} keyName={key.name} who={who} free={free} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
