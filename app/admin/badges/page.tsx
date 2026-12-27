import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { TRACK_FELLOWS } from "@/lib/admin/scope";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { badgesHref, readFilters, type SearchParams } from "@/lib/badges/filters";
import { BADGES_PAGE_SIZE, listBadgeHolders } from "@/lib/badges/service";

import { BadgesView } from "./badges-view";

export const metadata: Metadata = {
  title: "Badges | Admin | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

export default async function BadgesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { user } = await requirePermission("/admin/badges", TRACK_FELLOWS);
  const { page, ...filters } = readFilters(await searchParams);
  const list = await withViewer((_session, db) => listBadgeHolders(db, { filters, page, manager: { ...user, teaches: [] } }));
  const pageCount = Math.max(1, Math.ceil(list.total / BADGES_PAGE_SIZE));
  if (page > pageCount) redirect(badgesHref(filters, pageCount));
  return <BadgesView list={list} filters={filters} pageCount={pageCount} />;
}
