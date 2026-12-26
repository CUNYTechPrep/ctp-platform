import type { Metadata } from "next";

import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { listCodeKeyHolders } from "@/lib/ai/code-keys";
import { loadPlatformTokens } from "@/lib/ai/token-use";
import { toPeriod } from "@/lib/ai/tokens";
import { requireRole, withViewer } from "@/lib/auth/session";

import { CodeUseView } from "./code-use-view";
import { TokensView } from "./tokens-view";

export const metadata: Metadata = { title: "Tokens | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function TokensPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole("/admin/tokens", "STAFF");
  const { days } = await searchParams;
  const period = toPeriod(Array.isArray(days) ? days[0] : days);
  const now = new Date();
  const [{ tokens, fellows }, use] = await Promise.all([withViewer(async (_session, db) => ({ tokens: await loadPlatformTokens(db, period, now), fellows: await listCodeKeyHolders(db) })), getCodeUse()]);
  return (
    <>
      <TokensView tokens={tokens} period={period} />
      <CodeUseView use={use} fellows={fellows} now={now} />
    </>
  );
}
