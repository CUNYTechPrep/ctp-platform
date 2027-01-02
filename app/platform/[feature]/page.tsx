import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SampleBadge, WHY_NOT } from "@/components/ctp/dashboard-card";
import { withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";
import { openDashboard } from "@/lib/platform/access";
import { toDashboardDays } from "@/lib/platform/days";
import { FEATURES } from "@/lib/platform/features";
import { openSources } from "@/lib/platform/read";
import { loadView } from "@/lib/platform/run";

import { PlatformFrame } from "../platform-frame";

export const metadata: Metadata = { title: "Platform | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// The view of one feature, from its file in dashboards/.
export default async function FeaturePage({ params, searchParams }: { params: Promise<{ feature: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { feature: slug } = await params;
  await openDashboard(`/platform/${slug}`);
  const views = FEATURES.filter(({ view }) => view);
  const feature = views.find((each) => each.slug === slug);
  if (!feature?.view) notFound();
  const { view } = feature;
  const days = toDashboardDays([(await searchParams).days].flat()[0]);
  const env = await readRuntimeEnv();
  const result = await withViewer((_session, db) => loadView(openSources(db, env, days, new Date()), view));
  return (
    <PlatformFrame views={views} slug={slug} title={feature.name} days={days}>
      {result.state === "ok" ? (
        <>
          {/* Not a paragraph: a badge is a block, and a browser would take it out of one. */}
          {result.sample && <div className="flex flex-wrap items-center gap-2"><SampleBadge /> Some of the numbers here are made up.</div>}
          {result.value}
        </>
      ) : (
        <p className="text-muted-foreground">{WHY_NOT[result.state]}</p>
      )}
    </PlatformFrame>
  );
}
