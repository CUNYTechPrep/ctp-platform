import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { TRACK_FELLOWS } from "@/lib/admin/scope";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { BADGES_PAGE_SIZE, listBadgeHolders } from "@/lib/badges/service";

import { BadgesView, badgesHref } from "./badges-view";

export const metadata: Metadata = {
  title: "Badges | Admin | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

export default async function BadgesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePermission("/admin/badges", TRACK_FELLOWS);
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const q = first(params.q).trim().slice(0, 80);
  const asked = Number.parseInt(first(params.page), 10);
  const page = asked >= 1 && asked <= 10_000 ? asked : 1;
  const list = await withViewer((_session, db) => listBadgeHolders(db, { q, page, manager: { ...user, teaches: [] } }));
  const pageCount = Math.max(1, Math.ceil(list.total / BADGES_PAGE_SIZE));
  if (page > pageCount) redirect(badgesHref(q, pageCount));
  return <BadgesView list={list} q={q} pageCount={pageCount} />;
}
