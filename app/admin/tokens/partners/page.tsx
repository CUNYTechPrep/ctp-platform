import type { Metadata } from "next";

import { readBrought } from "@/lib/ai/brought-backends";
import { routerWith } from "@/lib/ai/create-router-key";
import { loadStaffBackends } from "@/lib/ai/partner-backends-staff";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

import { TokensFrame } from "../tokens-frame";
import { PartnerBackendsView } from "./partner-backends-view";

export const metadata: Metadata = { title: "Partners' keys | AI | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PartnerBackendsPage() {
  const { user } = await requirePermission("/admin/tokens/partners", "router.accounts");
  const brought = await readBrought(routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_BACKENDS_TOKEN"), null);
  const page = await withViewer((_session, db) => loadStaffBackends(db, brought));
  return (
    <TokensFrame who={user} current="/admin/tokens/partners" title="Partners' keys" description="The AI keys that EPL partners connected themselves, the models they offer, and CTP's limits for them.">
      <PartnerBackendsView page={page} />
    </TokensFrame>
  );
}
