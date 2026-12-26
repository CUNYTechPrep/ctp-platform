import type { Metadata } from "next";

import { loadPlatformTokens } from "@/lib/ai/token-use";
import { toPeriod } from "@/lib/ai/tokens";
import { requireRole, withViewer } from "@/lib/auth/session";

import { TokensView } from "./tokens-view";

export const metadata: Metadata = { title: "Tokens | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function TokensPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole("/admin/tokens", "STAFF");
  const { days } = await searchParams;
  const period = toPeriod(Array.isArray(days) ? days[0] : days);
  const tokens = await withViewer((_session, db) => loadPlatformTokens(db, period, new Date()));
  return <TokensView tokens={tokens} period={period} />;
}
