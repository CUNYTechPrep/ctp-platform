import type { Metadata } from "next";

import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { canCheck } from "@/lib/ai/limit-names";
import { readRouterLimits } from "@/lib/ai/router-limits";
import { requirePermission } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

import { LimitsView } from "../limits-form";
import { TokensFrame } from "../tokens-frame";

export const metadata: Metadata = { title: "Limits | Tokens | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function LimitsPage() {
  const { user } = await requirePermission("/admin/tokens/limits", "router.limits");
  const env = await readRuntimeEnv();
  // The keys say what holds when the limits themselves can't be read.
  const [limits, use] = await Promise.all([readRouterLimits(routerWith(env, "CLASSROOM_ROUTER_LIMITS_TOKEN")), getCodeUse()]);
  return (
    <TokensFrame who={user} current="/admin/tokens/limits" title="Limits" description="How much one key can use, and how long one request can be.">
      <LimitsView use={limits} checks={canCheck(limits)} keyParts={use.state === "ok" ? [...use.keys, ...use.models].flatMap(({ parts = [] }) => parts) : []} />
    </TokensFrame>
  );
}
