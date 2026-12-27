import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { BadgesView, badgesHref } from "@/app/admin/badges/badges-view";
import { BADGES_PAGE_SIZE, listBadgeHolders } from "@/lib/badges/service";

import { openTeaching } from "../open-teaching";

export const metadata: Metadata = { title: "Badges of your fellows | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

const PATH = "/teaching/badges";

/** The badges of the fellows an instructor teaches now. */
export default async function TeachingBadgesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const q = first(params.q).trim().slice(0, 80);
  const asked = Number.parseInt(first(params.page), 10);
  const page = asked >= 1 && asked <= 10_000 ? asked : 1;
  const list = await openTeaching(PATH, (db, manager) => listBadgeHolders(db, { q, page, manager, taught: true }));
  const pageCount = Math.max(1, Math.ceil(list.total / BADGES_PAGE_SIZE));
  if (page > pageCount) redirect(badgesHref(q, pageCount, PATH));
  return <BadgesView path={PATH} list={list} q={q} pageCount={pageCount} />;
}
