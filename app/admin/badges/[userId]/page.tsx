import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { TRACK_FELLOWS } from "@/lib/admin/scope";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { readFilters, readOrder, type SearchParams } from "@/lib/badges/filters";
import { loadBadgeHolder } from "@/lib/badges/service";
import { loadHomeworkViewer } from "@/lib/homework/access";
import { loadReader } from "@/lib/team-notes/service";

import { FellowView } from "../fellow-view";

// Without the name: a title ends up in the browser's history.
export const metadata: Metadata = { title: "Level and self-advocacy | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** One fellow's level and entries, for the staff of their track. For anyone else's fellow there's no such page. */
export default async function BadgeHolderPage({ params, searchParams }: { params: Promise<{ userId: string }>; searchParams: Promise<SearchParams> }) {
  const { user } = await requirePermission("/admin/badges", TRACK_FELLOWS);
  const [{ userId }, search] = await Promise.all([params, searchParams]);
  const { page: _page, ...filters } = readFilters(search);
  const fellow = await withViewer(async (_session, db) => loadBadgeHolder(db, userId, { filters, manager: { ...user, teaches: [] }, reader: await loadReader(db, await loadHomeworkViewer(db, user)) }));
  if (!fellow) notFound();
  return <FellowView fellow={fellow} filters={filters} by={readOrder(search)} />;
}
