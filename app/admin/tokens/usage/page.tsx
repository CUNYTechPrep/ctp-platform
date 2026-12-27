import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { keysSeenBy, usageSeen } from "@/lib/ai/keys-seen";
import { listKeyHolders } from "@/lib/ai/router-keys";
import { readRouterUsage } from "@/lib/ai/router-usage";
import { toUsageFilters, usageHref } from "@/lib/ai/usage-table";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

import { TokensFrame } from "../tokens-frame";
import { UsageView } from "../usage-view";

export const metadata: Metadata = { title: "Usage | Tokens | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function UsagePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePermission("/admin/tokens/usage", "tokens.view");
  const params = await searchParams;
  const filters = toUsageFilters(params);
  // The boxes send every choice, also the empty ones. This way a filter and a line that was pressed have the same address.
  const asked = new URLSearchParams(Object.entries(params).flatMap(([name, value]) => [value ?? []].flat().map((each) => [name, each])));
  if (asked.size > 0 && usageHref(filters) !== `/admin/tokens/usage?${asked}`) redirect(usageHref(filters));
  const now = new Date();
  const env = await readRuntimeEnv();
  const [holders, usage] = await Promise.all([withViewer((_session, db) => listKeyHolders(db, now, user)), readRouterUsage(env, filters.days)]);
  const seen = keysSeenBy(user, holders);
  return (
    <TokensFrame who={user} current="/admin/tokens/usage" title="Usage" description={`${seen.all ? "What every key used, the platform's own too." : `What ${seen.called} used.`} Pick what the table is for, and press a name to see what's in it.`}>
      <UsageView usage={usageSeen(usage, seen)} people={seen.people} filters={filters} />
    </TokensFrame>
  );
}
