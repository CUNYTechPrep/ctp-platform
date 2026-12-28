import type { Metadata } from "next";

import { requirePermission, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";
import { toDashboardDays } from "@/lib/platform/days";
import { FEATURES } from "@/lib/platform/features";
import { GENERAL } from "@/lib/platform/general";
import { openSources } from "@/lib/platform/read";
import { loadCards } from "@/lib/platform/run";

import { PLATFORM, PlatformFrame } from "./platform-frame";
import { PlatformView } from "./platform-view";

export const metadata: Metadata = { title: "Platform | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// Counts only. Nothing here is about one person.
export default async function PlatformPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission(PLATFORM, "platform.view");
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
    <PlatformFrame views={FEATURES.filter(({ view }) => view)} slug={null} title="Platform" description="What's failing, what's slow and what's being used." days={days}>
      <PlatformView groups={groups} />
    </PlatformFrame>
  );
}
