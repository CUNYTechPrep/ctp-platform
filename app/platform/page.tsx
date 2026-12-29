import type { Metadata } from "next";

import { withViewer } from "@/lib/auth/session";
import { readRuntimeEnv, stringVar } from "@/lib/env";
import { can } from "@/lib/permissions";
import { openDashboard } from "@/lib/platform/access";
import { toDashboardDays } from "@/lib/platform/days";
import { FEATURES } from "@/lib/platform/features";
import { GENERAL } from "@/lib/platform/general";
import { openSources } from "@/lib/platform/read";
import { loadCards } from "@/lib/platform/run";

import { PLATFORM, PlatformFrame } from "./platform-frame";
import { PlatformView } from "./platform-view";

export const metadata: Metadata = { title: "Platform | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// Every fellow, TA and instructor can open this. Counts only: nothing here is about one person.
export default async function PlatformPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await openDashboard(PLATFORM);
  const days = toDashboardDays([(await searchParams).days].flat()[0]);
  const env = await readRuntimeEnv();
  const groups = await withViewer((_session, db) => {
    const sources = openSources(db, env, days, new Date());
    return Promise.all([
      ...GENERAL.map(async ({ title, cards }) => ({ title, cards: await loadCards(sources, cards) })),
      ...FEATURES.filter(({ cards }) => cards?.length).map(async ({ name, slug, cards = [], view }) => ({ title: name, href: view && `${PLATFORM}/${slug}`, cards: await loadCards(sources, cards) })),
    ]);
  });
  return (
    <PlatformFrame views={FEATURES.filter(({ view }) => view)} slug={null} title="Platform" description="What's failing, what's slow and what's being used." days={days} admin={can(user, "admin.open")}>
      <PlatformView groups={groups} worker={stringVar(env, "WORKER_NAME") ?? null} cloudflare={can(user, "platform.view")} />
    </PlatformFrame>
  );
}
