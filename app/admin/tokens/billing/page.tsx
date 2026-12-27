import type { Metadata } from "next";

import { routerWith } from "@/lib/ai/create-router-key";
import { getBackends } from "@/lib/ai/router-backends";
import { requirePermission } from "@/lib/auth/session";
import { readAnthropicUse } from "@/lib/billing/anthropic";
import { readCloudflareBill } from "@/lib/billing/cloudflare";
import { billingMonths, pickMonth } from "@/lib/billing/months";
import { readRuntimeEnv } from "@/lib/env";

import { TokensFrame } from "../tokens-frame";
import { BillingView } from "./billing-view";

export const metadata: Metadata = { title: "Billing | Tokens | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// Sums for whole accounts. Nothing here is about one key or one person.
export default async function BillingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePermission("/admin/tokens/billing", "billing.view");
  const now = new Date();
  const month = pickMonth([(await searchParams).month].flat()[0], now);
  const [env, backends] = await Promise.all([readRuntimeEnv(), getBackends()]);
  const [cloudflare, anthropic] = await Promise.all([readCloudflareBill(env, month), readAnthropicUse(routerWith(env, "CLASSROOM_ROUTER_USAGE_TOKEN"), backends, month)]);
  return (
    <TokensFrame who={user} current="/admin/tokens/billing" title="Billing" description="What Cloudflare bills, and what the calls to Anthropic cost, for whole accounts. Nothing here is about one person.">
      <BillingView month={month} months={billingMonths(now)} cloudflare={cloudflare} anthropic={anthropic} />
    </TokensFrame>
  );
}
