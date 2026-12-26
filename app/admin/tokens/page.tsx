import type { Metadata } from "next";

import { roomFor } from "@/lib/ai/backends";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { keyMaker, routerWith } from "@/lib/ai/create-router-key";
import { canCheck } from "@/lib/ai/limit-names";
import { getBackends } from "@/lib/ai/router-backends";
import { readRouterLimits } from "@/lib/ai/router-limits";
import { listKeyHolders } from "@/lib/ai/router-keys";
import { loadPlatformTokens } from "@/lib/ai/token-use";
import { toPeriod } from "@/lib/ai/tokens";
import { requireRole, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

import { AccountsLink } from "./accounts-link";
import { CodeUseView } from "./code-use-view";
import { LimitsView } from "./limits-form";
import { TokensView } from "./tokens-view";

export const metadata: Metadata = { title: "Tokens | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function TokensPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireRole("/admin/tokens", "STAFF");
  const { days } = await searchParams;
  const period = toPeriod(Array.isArray(days) ? days[0] : days);
  const now = new Date();
  const env = await readRuntimeEnv();
  const [{ tokens, people }, use, limits, backends] = await Promise.all([withViewer(async (_session, db) => ({ tokens: await loadPlatformTokens(db, period, now), people: await listKeyHolders(db, now) })), getCodeUse(), readRouterLimits(routerWith(env, "CLASSROOM_ROUTER_LIMITS_TOKEN")), getBackends()]);
  // An older router has no limits for one key, and can't say what a change would do.
  const checks = canCheck(limits);
  return (
    <>
      <TokensView tokens={tokens} period={period} />
      <CodeUseView use={use} people={people} now={now} canCreate={keyMaker(env) !== null} canStop={routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN") !== null} prompt={(limits.state === "ok" && limits.tokens?.find(({ name }) => name === "prompt")) || null} limits={checks && limits.state === "ok" ? limits.limits : null} room={{ CODE: roomFor(backends, "claude_code") ?? undefined, MODELS: roomFor(backends, "claude") ?? undefined }} checks={checks || backends.state === "ok"} />
      <AccountsLink backends={backends} />
      <LimitsView use={limits} checks={checks} keyParts={use.state === "ok" ? [...use.keys, ...use.models].flatMap(({ parts = [] }) => parts) : []} />
    </>
  );
}
