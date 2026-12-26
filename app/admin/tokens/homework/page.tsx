import type { Metadata } from "next";

import { loadPlatformTokens } from "@/lib/ai/token-use";
import { toPeriod } from "@/lib/ai/tokens";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { can } from "@/lib/permissions";

import { HomeworkUseView } from "../homework-use-view";
import { TokensFrame } from "../tokens-frame";

export const metadata: Metadata = { title: "Homework AI | Tokens | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function HomeworkTokensPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePermission("/admin/tokens/homework", "tokens.view");
  const { days } = await searchParams;
  const period = toPeriod(Array.isArray(days) ? days[0] : days);
  const tokens = await withViewer((_session, db) => loadPlatformTokens(db, user, period, new Date()));
  return (
    <TokensFrame who={user} current="/admin/tokens/homework" title="Homework AI" description="What the help from Claude in the homework used. It counts tokens, never what anyone wrote.">
      <HomeworkUseView tokens={tokens} period={period} all={can(user, "use.everyone")} />
    </TokensFrame>
  );
}
