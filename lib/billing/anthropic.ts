// What the calls to Anthropic cost, from the tokens that came back with each one and the list prices. The router works
// it out for every call and keeps it (docs/ai.md), so this only adds it up. Anthropic's own cost report
// needs a key that the platform shouldn't have, so this is never called a bill. By account and model, and never by key or person. Server only.

import { z } from "zod";

import { backendName, type Backends } from "../ai/backends";
import type { Router } from "../ai/create-router-key";
import { LIMIT_NAMES } from "../ai/limit-names";
import { ask, nextToKeys } from "../ai/router-change";
import type { BillingMonth } from "./months";

const TIMEOUT_MS = 10_000;
const amount = z.number().nonnegative();
// Only the usage database can add up by account.
const reportSchema = z.object({
  source: z.literal("d1"),
  since: z.iso.date().nullable(),
  more: z.literal(false).optional(),
  rows: z.array(z.object({ backend: z.string().regex(/^anthropic(:|$)/), model: z.string().min(1), requests: amount, errors: amount, est_usd: amount, sampled: amount.optional() })),
});

export type AnthropicAccount = { id: string; name: string; /** An EPL partner pays. Null when we can't tell now. */ partner: boolean | null; cost: number; calls: number; models: { name: string; cost: number; calls: number }[] };
export type AnthropicUse =
  | { state: "off" }
  | { state: "unavailable" }
  | { state: "ok"; accounts: AnthropicAccount[]; total: number; calls: number; /** Ended with an error. */ failed: number; /** Counted from a sample, for days before every call was kept. */ sampled: number; /** The first day that there's anything from, when that's after the start of the month. */ since: string | null };

const modelName = (model: string) => (model === "batch" ? "Batches" : Object.hasOwn(LIMIT_NAMES, model) ? LIMIT_NAMES[model as keyof typeof LIMIT_NAMES] : model);

export async function readAnthropicUse(router: Router | null, backends: Backends, month: BillingMonth, fetcher: typeof fetch = fetch): Promise<AnthropicUse> {
  const address = nextToKeys(router, "usage");
  if (!router || !address) return { state: "off" };
  try {
    const response = await ask(router, `${address}?${new URLSearchParams({ backend: "anthropic", by: "backend,model", from: month.from, to: month.to, limit: "5000" })}`, TIMEOUT_MS, fetcher);
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`status ${response.status}`);
    }
    const { rows, since } = reportSchema.parse(await response.json());
    const known = backends.state === "ok" ? backends.backends : [];
    const sum = (list: typeof rows, name: "requests" | "errors" | "est_usd" | "sampled") => list.reduce((all, row) => all + (row[name] ?? 0), 0);
    const accounts = [...new Set(rows.map(({ backend }) => backend))].map((id): AnthropicAccount => {
      const [mine, account] = [rows.filter(({ backend }) => backend === id), known.find((one) => one.id === id)];
      return { id, name: backendName(account ?? { id }), partner: account?.account?.partner ?? null, cost: sum(mine, "est_usd"), calls: sum(mine, "requests"), models: mine.map(({ model, est_usd, requests }) => ({ name: modelName(model), cost: est_usd, calls: requests })).sort((a, b) => b.cost - a.cost || a.name.localeCompare(b.name)) };
    });
    return { state: "ok", accounts: accounts.sort((a, b) => b.cost - a.cost || a.name.localeCompare(b.name)), total: sum(rows, "est_usd"), calls: sum(rows, "requests"), failed: sum(rows, "errors"), sampled: sum(rows, "sampled"), since: since === null || since > month.from ? since : null };
  } catch {
    console.error("classroom router: no use for the billing report, because it didn't answer in time or not in its format");
    return { state: "unavailable" };
  }
}
