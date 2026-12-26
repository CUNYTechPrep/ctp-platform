import type { Metadata } from "next";

import { keysSeenBy, usageSeen } from "@/lib/ai/keys-seen";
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
  const [holders, usage] = await Promise.all([withViewer((_session, db) => listKeyHolders(db, now, user)), readRouterUsage(env, filters.days)]);
  const seen = keysSeenBy(user, holders);
  return (
    <TokensFrame who={user} current="/admin/tokens/usage" title="Usage" description={`${seen.all ? "What every key used, the platform's own too." : "What the keys you look after used."} Pick what the table is for, and press a heading to sort by it.`}>
      <UsageView usage={usageSeen(usage, seen)} people={seen.people} filters={filters} />
    </TokensFrame>
  );
}
