import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { isChangeKind } from "@/lib/ai/account-changes";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { loadPartnerPage } from "@/lib/ai/partner-account";
import { requireRole, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

import { PartnerView } from "./partner-view";

export const metadata: Metadata = { title: "Your Claude account | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// For an EPL partner, and only the accounts they own. The address can pick one of those. Any other is a 404.
export default async function PartnerPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requireRole("/partner", "EPL_PARTNER");
  const params = await searchParams;
  const [account, changes] = [[params.account].flat()[0], [params.changes].flat()[0]];
  const [env, use] = await Promise.all([readRuntimeEnv(), getCodeUse()]);
  const sources = { router: routerWith(env, "CLASSROOM_ROUTER_BACKENDS_TOKEN"), usage: routerWith(env, "CLASSROOM_ROUTER_USAGE_TOKEN"), use, now: new Date() };
  const page = await withViewer((_session, db) => loadPartnerPage(db, { userId: user.id, account, changes: isChangeKind(changes) ? changes : null }, sources));
  if (page.state === "not-theirs") notFound();
  return <PartnerView page={page} />;
}
