import type { Metadata } from "next";

import { routerWith } from "@/lib/ai/create-router-key";
import { readOwners } from "@/lib/ai/owner-rows";
import { getBackends } from "@/lib/ai/router-backends";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { readCloudflareBill } from "@/lib/billing/cloudflare";
import { billingMonths, pickMonth } from "@/lib/billing/months";
import { readRouterUse } from "@/lib/billing/router";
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
  const [env, backends, owners] = await Promise.all([readRuntimeEnv(), getBackends(), withViewer((_session, db) => readOwners(db))]);
  const [cloudflare, router] = await Promise.all([readCloudflareBill(env, month), readRouterUse(routerWith(env, "CLASSROOM_ROUTER_USAGE_TOKEN"), backends, owners, month)]);
  return (
    <TokensFrame who={user} current="/admin/tokens/billing" title="Billing" description="What Workers AI costs, and what each model backend used. Nothing here is about one person.">
      <BillingView month={month} months={billingMonths(now)} cloudflare={cloudflare} router={router} />
    </TokensFrame>
  );
}
