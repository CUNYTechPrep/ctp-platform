import type { ReactNode } from "react";

import { FilterLinks } from "@/components/homework/filter-links";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AnthropicAccount, AnthropicUse } from "@/lib/billing/anthropic";
import type { CloudflareBill } from "@/lib/billing/cloudflare";
import { dayInWords, type BillingMonth } from "@/lib/billing/months";

import { number, Section, Tile } from "../used-table";

const money = (value: number, currency = "USD") => (value > 0 && value < 0.01 ? `less than ${(0.01).toLocaleString("en-US", { style: "currency", currency })}` : value.toLocaleString("en-US", { style: "currency", currency }));
const days = (from: string, to: string) => (from === to ? dayInWords(from) : `${dayInWords(from)} to ${dayInWords(to)}`);
const ordinal = (day: number) => `${day}${["th", "st", "nd", "rd"][day % 100 > 10 && day % 100 < 14 ? 0 : day % 10] ?? "th"}`;
const Says = ({ children }: { children: ReactNode }) => <p className="max-w-prose text-muted-foreground">{children}</p>;

/** Both numbers for one month, side by side and each with where it comes from. They're only added up when both are there. */
export function BillingView({ month, months, cloudflare, anthropic }: { month: BillingMonth; months: BillingMonth[]; cloudflare: CloudflareBill; anthropic: AnthropicUse }) {
  const ours = anthropic.state === "ok" ? anthropic.accounts.filter(({ partner }) => partner !== true) : [];
  const partners = anthropic.state === "ok" && ours.length < anthropic.accounts.length;
  const ctp = ours.reduce((sum, { cost }) => sum + cost, 0);
  const both = cloudflare.state === "ok" && cloudflare.currency === "USD" && anthropic.state === "ok";
  return (
    <div className="flex flex-col gap-8">
      <div className="grid gap-3">
        <FilterLinks label="Month" options={months.map(({ id, name, over }) => ({ href: over ? `/admin/tokens/billing?month=${id}` : "/admin/tokens/billing", text: name, current: id === month.id }))} />
        <p className="text-muted-foreground">
          {month.over ? "The whole month" : "This month so far"}: {days(month.from, month.to)}, in UTC.
        </p>
        <dl className="grid gap-4 sm:grid-cols-3">
          <Tile label="Billed by Cloudflare" value={cloudflare.state === "ok" ? money(cloudflare.total, cloudflare.currency) : cloudflare.state === "off" ? "Not connected" : "Not available"} />
          <Tile label="Anthropic, from each call" value={anthropic.state === "ok" ? money(ctp) : anthropic.state === "off" ? "Not connected" : "Not available"} more={anthropic.state !== "ok" ? undefined : partners ? "Estimated, without the accounts that partners pay for" : "Estimated from list prices"} />
          <Tile label="Together" value={both ? (cloudflare.total + ctp >= 0.01 ? `About ${money(cloudflare.total + ctp)}` : money(cloudflare.total + ctp)) : "Not available"} more={both ? undefined : "It takes both numbers"} />
        </dl>
      </div>
      <Cloudflare bill={cloudflare} month={month} />
      <Anthropic use={anthropic} month={month} />
    </div>
  );
}

function Cloudflare({ bill, month }: { bill: CloudflareBill; month: BillingMonth }) {
  return (
    <Section title="Billed by Cloudflare" body="For CTP's whole Cloudflare account, also what has nothing to do with the models.">
      {bill.state === "off" && <Says>This isn&apos;t connected yet. The platform needs the number of the Cloudflare account and a token that can only read its billing.</Says>}
      {bill.state === "unavailable" && <Says>Cloudflare didn&apos;t answer, so this number isn&apos;t available. Try again in a minute.</Says>}
      {bill.state === "ok" && bill.covers === null && <Says>Cloudflare has no charges for these days in its report{month.over ? "" : " yet"}.</Says>}
      {bill.state === "ok" && bill.covers && (
        <>
          <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label="Billed by Cloudflare, by product" tabIndex={0}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Product</TableHead>
                  <TableHead scope="col" className="text-right">Billed</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bill.services.map(({ name, cost }) => (
                  <TableRow key={name}>
                    <TableHead scope="row" className="whitespace-normal text-foreground">{name}</TableHead>
                    <TableCell className="text-right tabular-nums">{money(cost, bill.currency)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="max-w-prose text-sm text-muted-foreground">
            Cloudflare&apos;s report covers {days(bill.covers.from, bill.covers.to)}. {bill.invoiceDay !== null && bill.invoiceDay !== 1 && `Its invoices start on the ${ordinal(bill.invoiceDay)} of a month, so one invoice has other days than this. `}
            It&apos;s what the use costs. A plan with a fixed price may not be in it.
          </p>
        </>
      )}
    </Section>
  );
}

function Anthropic({ use, month }: { use: AnthropicUse; month: BillingMonth }) {
  return (
    <Section title="Anthropic, from each call" body="The tokens that came back with each call, at Anthropic's list prices. It isn't a bill, and the real one can be a little different.">
      {use.state === "off" && <Says>This isn&apos;t connected yet. The platform needs the address and a token of the classroom router.</Says>}
      {use.state === "unavailable" && <Says>The classroom router didn&apos;t answer, so these numbers aren&apos;t available. Try again in a minute.</Says>}
      {use.state === "ok" && use.accounts.length === 0 && <Says>No call to Anthropic on these days.</Says>}
      {use.state === "ok" && use.accounts.map((account) => <OneAccount key={account.id} account={account} />)}
      {use.state === "ok" && (
        <p className="max-w-prose text-sm text-muted-foreground">
          {use.accounts.length > 0 && `${number(use.calls)} ${use.calls === 1 ? "call" : "calls"}, and ${number(use.failed)} of them ended with an error. For a call that came back without its tokens, the router counts a guess on the high side. It doesn't say how many did. `}
          {use.sampled > 0 && `${number(use.sampled)} calls are counted from a sample. `}
          {use.since && use.since <= month.to && `The router has this only from ${dayInWords(use.since)} on. `}
          {use.since && use.since > month.to && "The router has nothing from that long ago. "}
          {!month.over && "It's up to the last minute or so."}
        </p>
      )}
    </Section>
  );
}

function OneAccount({ account: { name, partner, cost, calls, models } }: { account: AnthropicAccount }) {
  return (
    <div className="grid gap-2">
      <h3 className="font-heading text-base font-semibold">{name}</h3>
      {partner !== false && <p className="text-sm text-muted-foreground">{partner ? "An EPL partner pays for this one." : "We can't tell right now if an EPL partner pays for this one."}</p>}
      <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label={`${name}, by model`} tabIndex={0}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Used for</TableHead>
              <TableHead scope="col" className="text-right">Calls</TableHead>
              <TableHead scope="col" className="text-right">Estimated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {models.map((model) => (
              <TableRow key={model.name}>
                <TableHead scope="row" className="whitespace-normal text-foreground">{model.name}</TableHead>
                <TableCell className="text-right tabular-nums">{number(model.calls)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(model.cost)}</TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableHead scope="row" className="font-semibold text-foreground">Together</TableHead>
              <TableCell className="text-right font-medium tabular-nums">{number(calls)}</TableCell>
              <TableCell className="text-right font-medium tabular-nums">{money(cost)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
