import type { Metadata } from "next";

import { listKeyHolders } from "@/lib/ai/router-keys";
import { readRouterUsage } from "@/lib/ai/router-usage";
import { toUsageFilters } from "@/lib/ai/usage-table";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

import { TokensFrame } from "../tokens-frame";
import { UsageView } from "../usage-view";

export const metadata: Metadata = { title: "Usage | Tokens | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function UsagePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePermission("/admin/tokens/usage", "tokens.view");
  const filters = toUsageFilters(await searchParams);
  const now = new Date();
  const env = await readRuntimeEnv();
  const [people, usage] = await Promise.all([withViewer((_session, db) => listKeyHolders(db, now)), readRouterUsage(env, filters.days)]);
  return (
    <TokensFrame who={user} current="/admin/tokens/usage" title="Usage" description="What every key used, the platform's own too. Pick what the table is for, and press a heading to sort by it.">
      <UsageView usage={usage} people={people} filters={filters} />
    </TokensFrame>
  );
}
