// What Cloudflare bills for Workers AI, from its billable usage report (docs/billing.md). Server only: the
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

/**
 * The report is for everything on the account, and only Workers AI goes any further than this file. Cloudflare doesn't
 * document the name it has there, so both names of a charge are looked at.
 */
const isWorkersAi = ({ ServiceName, ServiceFamilyName }: z.infer<typeof chargeSchema>) => [ServiceName, ServiceFamilyName ?? ""].some((name) => /^(cloudflare\s+)?workers[\s_-]*ai\b/i.test(name.trim()));

export type CloudflareBill =
  | { state: "off" }
  | { state: "unavailable" }
  | { state: "ok"; total: number; currency: string; /** False when the report has charges, and none of them is for Workers AI. */ found: boolean; /** The days that the report has charges for, both counted. Null without any. */ covers: { from: string; to: string } | null; /** The day of the month on which Cloudflare's invoices start. */ invoiceDay: number | null };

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
  const ours = charges.filter(isWorkersAi);
  const currencies = new Set(ours.map(({ BillingCurrency }) => BillingCurrency));
  if (currencies.size > 1) throw new Error("more than one currency");
  if (charges.length > 0 && ours.length === 0) console.warn(`cloudflare billing: no charge for Workers AI among ${[...new Set(charges.map(({ ServiceName, ServiceFamilyName }) => `${ServiceFamilyName ?? ""}/${ServiceName}`.slice(0, 80)))].slice(0, 30).join(", ")}`);
  const starts = charges.map(({ ChargePeriodStart }) => time(ChargePeriodStart));
  const ends = charges.map(({ ChargePeriodEnd }) => time(ChargePeriodEnd));
  const latest = answer.map(({ BillingPeriodStart }) => time(BillingPeriodStart)).sort((a, b) => b - a)[0];
  return {
    state: "ok",
    total: ours.reduce((sum, { BilledCost }) => sum + BilledCost, 0),
    currency: [...currencies][0] ?? "USD",
    found: ours.length > 0,
    covers: charges.length > 0 ? { from: new Date(Math.min(...starts)).toISOString().slice(0, 10), to: lastDayBefore(new Date(Math.max(...ends)).toISOString()) } : null,
    invoiceDay: latest === undefined ? null : new Date(latest).getUTCDate(),
  };
}
