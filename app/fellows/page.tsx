import type { Metadata } from "next";
import { forbidden, redirect } from "next/navigation";

import { requireUser, withViewer } from "@/lib/auth/session";
import { asksForLevels } from "@/lib/badges/asking";
import { fellowsHref, isPlain, readFilters, type SearchParams } from "@/lib/badges/filters";
import { BADGES_PAGE_SIZE, listBadgeHolders } from "@/lib/badges/service";

import { FellowsView } from "./fellows-view";

export const metadata: Metadata = { title: "Fellows | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** The fellows of a track for its staff, and the ones an instructor teaches now. Without a filter it opens on who's ready to review, when there's anyone. */
export default async function FellowsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { user } = await requireUser("/fellows");
  const search = await searchParams;
  const { page, ...asked } = readFilters(search);
  const found = await withViewer(async (_session, db) => {
    const asking = await asksForLevels(db, user);
    if (!asking) return null;
    const load = (filters: typeof asked) => listBadgeHolders(db, { filters, page, ...asking }).then((list) => ({ list, filters, teaches: asking.manager.teaches.length > 0 }));
    const ready = isPlain(search) ? await load({ ...asked, ready: true }) : null;
    return ready && ready.list.total > 0 ? { ...ready, byItself: true } : { ...(await load(asked)), byItself: false };
  });
  if (!found) forbidden();
  const pageCount = Math.max(1, Math.ceil(found.list.total / BADGES_PAGE_SIZE));
  if (page > pageCount) redirect(fellowsHref(found.filters, pageCount, found.byItself));
  return <FellowsView {...found} pageCount={pageCount} />;
}
