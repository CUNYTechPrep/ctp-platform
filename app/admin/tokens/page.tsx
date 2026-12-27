import type { Metadata } from "next";

import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { codeUseSeen, keysSeenBy } from "@/lib/ai/keys-seen";
import { getBackends } from "@/lib/ai/router-backends";
import { listKeyHolders } from "@/lib/ai/router-keys";
import { readRouterDays } from "@/lib/ai/router-usage";
import { toPeriod } from "@/lib/ai/tokens";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";
import { can } from "@/lib/permissions";

import { AccountsLink } from "./accounts-link";
import { OverviewView } from "./overview-view";
import { TokensFrame } from "./tokens-frame";

export const metadata: Metadata = { title: "Overview | Tokens | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function TokensPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePermission("/admin/tokens", "tokens.view");
  const { days } = await searchParams;
  const period = toPeriod(Array.isArray(days) ? days[0] : days);
  const now = new Date();
  const env = await readRuntimeEnv();
  const [holders, use, usage, backends] = await Promise.all([withViewer((_session, db) => listKeyHolders(db, now, user)), getCodeUse(), readRouterDays(env, period), getBackends()]);
  const seen = keysSeenBy(user, holders);
  return (
    <TokensFrame who={user} current="/admin/tokens" title="Tokens" description="What the models used, and the keys close to a limit. It counts tokens, never what anyone wrote.">
      <OverviewView usage={usage} use={use} seen={codeUseSeen(use, seen)} all={seen.all} called={seen.called} people={seen.people} period={period} now={now} />
      {can(user, "router.accounts") && <AccountsLink backends={backends} />}
    </TokensFrame>
  );
}
