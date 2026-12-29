import type { Metadata } from "next";

import { withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";
import { loadFlags } from "@/lib/experiments/flag-overview";
import { can } from "@/lib/permissions";
import { openDashboard } from "@/lib/platform/access";
import { flagAccess } from "@/lib/platform/flag-access";
import { toDashboardDays } from "@/lib/platform/days";
import { FEATURES } from "@/lib/platform/features";

import { FLAGS, PlatformFrame } from "../platform-frame";
import { FlagsView } from "./flags-view";

export const metadata: Metadata = { title: "Feature flags | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// Whoever can open the dashboard sees the flags. Fellows change the ones that aren't locked. The route checks both again.
export default async function FlagsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await openDashboard(`/platform/${FLAGS.slug}`);
  const days = toDashboardDays([(await searchParams).days].flat()[0]);
  const env = await readRuntimeEnv();
  const { overview, access } = await withViewer(async (_session, db) => ({ overview: await loadFlags(db, env, days, new Date()), access: await flagAccess(db, user) }));
  return (
    <PlatformFrame views={FEATURES.filter(({ view }) => view)} slug={FLAGS.slug} title="Feature flags" description="Switches that turn a feature on without a deploy, for some people or for everyone." days={days} admin={can(user, "admin.open")}>
      <FlagsView overview={overview} access={access} />
    </PlatformFrame>
  );
}
