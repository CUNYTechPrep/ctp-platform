import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { BadgesView } from "@/app/admin/badges/badges-view";
import { badgesHref, readFilters, type SearchParams } from "@/lib/badges/filters";
import { BADGES_PAGE_SIZE, listBadgeHolders } from "@/lib/badges/service";

import { openTeaching } from "../open-teaching";

export const metadata: Metadata = { title: "Badges of your fellows | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

const PATH = "/teaching/badges";

/** The badges of the fellows an instructor teaches now. */
export default async function TeachingBadgesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { page, ...filters } = readFilters(await searchParams);
  const list = await openTeaching(PATH, (db, manager) => listBadgeHolders(db, { filters, page, manager, taught: true }));
  const pageCount = Math.max(1, Math.ceil(list.total / BADGES_PAGE_SIZE));
  if (page > pageCount) redirect(badgesHref(filters, pageCount, PATH));
  return <BadgesView path={PATH} list={list} filters={filters} pageCount={pageCount} />;
}
