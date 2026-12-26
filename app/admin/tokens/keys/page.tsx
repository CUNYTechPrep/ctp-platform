import type { Metadata } from "next";

import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { keyMaker, routerWith } from "@/lib/ai/create-router-key";
import { listKeyHolders } from "@/lib/ai/router-keys";
import { readRouterLimits } from "@/lib/ai/router-limits";
import { requireRole, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

import { CodeUseView } from "../code-use-view";
import { TokensFrame } from "../tokens-frame";

export const metadata: Metadata = { title: "Keys | Tokens | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function KeysPage() {
  await requireRole("/admin/tokens/keys", "STAFF");
  const now = new Date();
  const env = await readRuntimeEnv();
  const [people, use, limits] = await Promise.all([withViewer((_session, db) => listKeyHolders(db, now)), getCodeUse(), readRouterLimits(routerWith(env, "CLASSROOM_ROUTER_LIMITS_TOKEN"))]);
  return (
    <TokensFrame current="/admin/tokens/keys" title="Keys" description="Who has which key, and what it used this month. Create a key here, or stop one.">
      <CodeUseView use={use} people={people} now={now} canCreate={keyMaker(env) !== null} canStop={routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN") !== null} prompt={(limits.state === "ok" && limits.tokens?.find(({ name }) => name === "prompt")) || null} />
    </TokensFrame>
  );
}
