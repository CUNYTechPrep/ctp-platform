import type { Metadata } from "next";

import { loadPlatformTokens } from "@/lib/ai/token-use";
import { toPeriod } from "@/lib/ai/tokens";
import { loadPlatformVoice } from "@/lib/ai/voice-use";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { can } from "@/lib/permissions";

import { HomeworkUseView } from "../homework-use-view";
import { TokensFrame } from "../tokens-frame";

export const metadata: Metadata = { title: "Platform AI | AI | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function HomeworkTokensPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePermission("/admin/tokens/homework", "tokens.view");
  const { days } = await searchParams;
  const period = toPeriod(Array.isArray(days) ? days[0] : days);
  const now = new Date();
  const [tokens, voice] = await withViewer((_session, db) => Promise.all([loadPlatformTokens(db, user, period, now), loadPlatformVoice(db, user, period, now)]));
  return (
    <TokensFrame who={user} current="/admin/tokens/homework" title="Platform AI" description="What the platform's own AI used, in the homework and in Brainstorm. It counts tokens and voice, never what anyone wrote or said.">
      <HomeworkUseView tokens={tokens} voice={voice} period={period} all={can(user, "use.everyone")} />
    </TokensFrame>
  );
}
