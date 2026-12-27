// What Cloudflare bills for the whole account, from its billable usage report (docs/billing.md). Server only: the
// token stays here, and it only reads billing. The page checks who's asking.

import { z } from "zod";

import { stringVar, type RuntimeEnv } from "../env";
import { lastDayBefore, type BillingMonth } from "./months";

const TIMEOUT_MS = 10_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const chargeSchema = z.object({
  BilledCost: z.number(),
  BillingCurrency: z.string().regex(/^[A-Z]{3}$/),
  BillingPeriodStart: z.iso.datetime({ offset: true }),
  ChargePeriodStart: z.iso.datetime({ offset: true }),
  ChargePeriodEnd: z.iso.datetime({ offset: true }),
  ServiceName: z.string(),
  ServiceFamilyName: z.string().nullish(),
});
const answerSchema = z.object({ success: z.literal(true), result: z.array(chargeSchema).nullable() });

export type CloudflareBill =
  | { state: "off" }
  | { state: "unavailable" }
  | { state: "ok"; total: number; currency: string; services: { name: string; cost: number }[]; /** The days that the charges are about, both counted. Null without any charge. */ covers: { from: string; to: string } | null; /** The day of the month on which Cloudflare's invoices start. */ invoiceDay: number | null };

export async function readCloudflareBill(env: RuntimeEnv, month: BillingMonth, fetcher: typeof fetch = fetch): Promise<CloudflareBill> {
  const [account, token] = [stringVar(env, "CLOUDFLARE_BILLING_ACCOUNT_ID"), stringVar(env, "CLOUDFLARE_BILLING_TOKEN")];
  if (!account || !token || !/^[0-9a-f]{32}$/.test(account)) return { state: "off" };
  // Cloudflare answers with nothing when the day its invoices start on isn't in the range. The month before always has it.
  const first = new Date(`${month.from}T00:00:00Z`);
  const from = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
  try {
    const response = await fetcher(`https://api.cloudflare.com/client/v4/accounts/${account}/billable-usage?${new URLSearchParams({ from, to: month.to })}`, {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
      // A redirect could take the token to another address.
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`status ${response.status}`);
    }
    return toBill(answerSchema.parse(await response.json()).result ?? [], month);
  } catch (error) {
    // A schema error can have parts of the answer in it.
    console.error(`cloudflare billing: no report, ${error instanceof Error && /^status \d+$/.test(error.message) ? error.message : "because it didn't answer in time or not in its format"}`);
    return { state: "unavailable" };
  }
}

function toBill(answer: z.infer<typeof chargeSchema>[], month: BillingMonth): CloudflareBill {
  const time = (value: string) => new Date(value).getTime();
  const [start, end] = [time(`${month.from}T00:00:00Z`), time(`${month.to}T00:00:00Z`) + DAY_MS];
  const charges = answer.filter(({ ChargePeriodStart: at }) => time(at) >= start && time(at) < end);
  const currencies = new Set(charges.map(({ BillingCurrency }) => BillingCurrency));
  if (currencies.size > 1) throw new Error("more than one currency");
  const services = new Map<string, number>();
  for (const { ServiceName, ServiceFamilyName, BilledCost } of charges) {
    const name = ServiceName.trim() || ServiceFamilyName?.trim() || "Something without a name";
    services.set(name, (services.get(name) ?? 0) + BilledCost);
  }
  const starts = charges.map(({ ChargePeriodStart }) => time(ChargePeriodStart));
  const ends = charges.map(({ ChargePeriodEnd }) => time(ChargePeriodEnd));
  const latest = answer.map(({ BillingPeriodStart }) => time(BillingPeriodStart)).sort((a, b) => b - a)[0];
  return {
    state: "ok",
    total: charges.reduce((sum, { BilledCost }) => sum + BilledCost, 0),
    currency: [...currencies][0] ?? "USD",
    services: [...services].map(([name, cost]) => ({ name, cost })).sort((a, b) => b.cost - a.cost || a.name.localeCompare(b.name)),
    covers: charges.length > 0 ? { from: new Date(Math.min(...starts)).toISOString().slice(0, 10), to: lastDayBefore(new Date(Math.max(...ends)).toISOString()) } : null,
    invoiceDay: latest === undefined ? null : new Date(latest).getUTCDate(),
  };
}
