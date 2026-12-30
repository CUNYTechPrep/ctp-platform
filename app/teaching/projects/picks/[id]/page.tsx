import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { requireUser, withViewer } from "@/lib/auth/session";
import { ROW_ID } from "@/lib/observability/private";
import { loadPicks } from "@/lib/pitches/picks";

import { PicksView } from "./picks-view";

export const metadata: Metadata = { title: "What everyone picked | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// Everyone's votes in a section. For whoever may change its teams, and for anyone else there's no such page.
export default async function PicksPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ROW_ID.test(id)) notFound();
  const { user } = await requireUser(`/teaching/projects/picks/${id}`);
  const page = await withViewer((_session, db) => loadPicks(db, user.id, id, new Date()));
  if (!page) notFound();
  return <PicksView page={page} />;
}
