import type { Metadata } from "next";

import { listOwners } from "@/lib/ai/backend-owners";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { platformKeyOf } from "@/lib/ai/platform-key";
import { readBackends } from "@/lib/ai/router-backends";
import { toKeyRows } from "@/lib/ai/router-key-rows";
import { listKeyHolders } from "@/lib/ai/router-keys";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

import { TokensFrame } from "../tokens-frame";
import { BackendsView } from "./backends-view";

export const metadata: Metadata = { title: "Model backends | Tokens | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function BackendsPage() {
  const { user } = await requirePermission("/admin/tokens/backends", "router.accounts");
  const now = new Date();
  const router = routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_BACKENDS_TOKEN");
  const [{ people, owners, partners, platformKey }, use, backends] = await Promise.all([
    withViewer(async (_session, db) => ({ people: await listKeyHolders(db, now), ...(await listOwners(db)), platformKey: await platformKeyOf(db) })),
    getCodeUse(),
    readBackends(router),
  ]);
  return (
    <TokensFrame who={user} current="/admin/tokens/backends" title="Model backends" description="Where the money for Claude and the other models comes from, how much there is each month, and what uses it.">
      <BackendsView backends={backends} keys={toKeyRows(use, people, now)} owners={owners} partners={partners} platformKey={platformKey} />
    </TokensFrame>
  );
}
