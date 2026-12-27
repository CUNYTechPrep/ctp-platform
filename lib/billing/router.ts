// What each model backend used, from what the router kept of every call (docs/ai.md): dollars from the tokens and the
// list prices, and credits for ElevenLabs. This only adds it up. Anthropic's own cost report
// needs a key that the platform shouldn't have, so this is never called a bill. By backend and model, and never by key or person. Server only.

import { z } from "zod";

import { backendName, ownerOf, ownerText, unitOf, type Backends, type OwnedBy, type OwnerRow, type Unit } from "../ai/backends";
import type { Router } from "../ai/create-router-key";
import { LIMIT_NAMES } from "../ai/limit-names";
import { ask, nextToKeys } from "../ai/router-change";
import type { BillingMonth } from "./months";
import { logError } from "../observability/log";

const TIMEOUT_MS = 10_000;
const amount = z.number().nonnegative();
// Only the usage database can add up by backend. A call that was refused before it got to one has none.
const reportSchema = z.object({
  source: z.literal("d1"),
  since: z.iso.date().nullable(),
  more: z.literal(false).optional(),
  rows: z.array(z.object({ backend: z.string().regex(/^(anthropic(:.*)?|workers-ai|elevenlabs|)$/), model: z.string(), requests: amount, errors: amount, est_usd: amount, elevenlabs_credits: amount.optional(), sampled: amount.optional() })),
});

export type AnthropicAccount = { id: string; name: string; /** Null when we can't tell now. */ owner: OwnedBy | null; cost: number; calls: number; models: { name: string; cost: number; calls: number }[] };
/** `used` is dollars, or credits for ElevenLabs. Null when the router has nothing from then or didn't say, which isn't 0. */
export type BackendUse = { id: string; name: string; unit: Unit; owner: OwnedBy | null; used: number | null; calls: number | null };
/** The numbers are about Anthropic, except for `backends`. */
export type RouterUse =
  | { state: "off" }
  | { state: "unavailable" }
  | { state: "ok"; /** Every one of them, also without any use. */ backends: BackendUse[]; /** False when the router didn't say which ones it has, so there may be more. */ allBackends: boolean; /** The router kept nothing yet in that month, so no sum here is known. */ nothingKept: boolean; accounts: AnthropicAccount[]; total: number; calls: number; /** Ended with an error. */ failed: number; /** Counted from a sample, for days before every call was kept. */ sampled: number; /** The first day that there's anything from, when that's after the start of the month. */ since: string | null };

const modelName = (model: string) => (model === "batch" ? "Batches" : Object.hasOwn(LIMIT_NAMES, model) ? LIMIT_NAMES[model as keyof typeof LIMIT_NAMES] : model);

/** CTP's first, then the others with what each owner has together, and last the ones we can't tell. */
const byOwner = (a: { owner: OwnedBy | null }, b: { owner: OwnedBy | null }) => {
  const [one, two] = [a, b].map(({ owner }) => (owner === null ? "2" : owner.kind === "CTP" ? "0" : `1${ownerText(owner)}`)) as [string, string];
  return one.localeCompare(two);
};

export async function readRouterUse(router: Router | null, backends: Backends, owners: readonly OwnerRow[], month: BillingMonth, fetcher: typeof fetch = fetch): Promise<RouterUse> {
  const address = nextToKeys(router, "usage");
  if (!router || !address) return { state: "off" };
  try {
    const response = await ask(router, `${address}?${new URLSearchParams({ by: "backend,model", from: month.from, to: month.to, limit: "5000" })}`, TIMEOUT_MS, fetcher);
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`status ${response.status}`);
    }
    const { rows: all, since } = reportSchema.parse(await response.json());
    const rows = all.filter(({ backend }) => backend.startsWith("anthropic"));
    const known = backends.state === "ok" ? backends.backends : [];
    const sum = (list: typeof rows, name: "requests" | "errors" | "est_usd" | "sampled") => list.reduce((all, row) => all + (row[name] ?? 0), 0);
    const ownerFor = (id: string): OwnedBy | null => {
      const one = known.find((other) => other.id === id);
      return one ? ownerOf(one, owners) : id.startsWith("anthropic") ? null : { kind: "CTP" };
    };
    const accounts = [...new Set(rows.map(({ backend }) => backend))].map((id): AnthropicAccount => {
      const [mine, account] = [rows.filter(({ backend }) => backend === id), known.find((one) => one.id === id)];
      return { id, name: backendName(account ?? { id }), owner: ownerFor(id), cost: sum(mine, "est_usd"), calls: sum(mine, "requests"), models: mine.map(({ model, est_usd, requests }) => ({ name: modelName(model), cost: est_usd, calls: requests })).sort((a, b) => b.cost - a.cost || a.name.localeCompare(b.name)) };
    });
    const from = since === null || since > month.from ? since : null;
    // Without a first day the router kept nothing at all.
    const nothingKept = since === null || since > month.to;
    const ids = [...new Set([...known.filter(({ id, ready }) => ready || all.some(({ backend }) => backend === id)).map(({ id }) => id), ...all.map(({ backend }) => backend)])].filter((id) => id !== "");
    const list = ids.map((id): BackendUse => {
      const [mine, one, unit] = [all.filter(({ backend }) => backend === id), known.find((other) => other.id === id), unitOf(id)];
      const amounts = mine.map((row) => (unit === "credits" ? row.elevenlabs_credits : row.est_usd));
      const used = nothingKept || amounts.includes(undefined) ? null : amounts.reduce<number>((so, value) => so + (value ?? 0), 0);
      return { id, name: backendName(one ?? { id }), unit, owner: ownerFor(id), used, calls: nothingKept ? null : sum(mine, "requests") };
    });
    // Anthropic first, then the ones that aren't an account there.
    const place = ({ id }: BackendUse) => (id.startsWith("anthropic") ? 0 : id === "workers-ai" ? 1 : 2);
    list.sort((a, b) => byOwner(a, b) || place(a) - place(b) || (b.used ?? 0) - (a.used ?? 0) || a.name.localeCompare(b.name));
    return { state: "ok", backends: list, allBackends: backends.state === "ok", nothingKept, accounts: accounts.sort((a, b) => byOwner(a, b) || b.cost - a.cost || a.name.localeCompare(b.name)), total: sum(rows, "est_usd"), calls: sum(rows, "requests"), failed: sum(rows, "errors"), sampled: sum(rows, "sampled"), since: from };
  } catch {
    logError("classroom router: no use for the billing report, because it didn't answer in time or not in its format");
    return { state: "unavailable" };
  }
}
