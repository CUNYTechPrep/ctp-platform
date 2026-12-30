import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { DASHBOARD } from "@/lib/auth/redirect";
import { requireUser, withViewer } from "@/lib/auth/session";
import { asksForLevels } from "@/lib/badges/asking";
import { readFilters, readOrder, type SearchParams } from "@/lib/badges/filters";
import { loadBadgeHolder } from "@/lib/badges/service";
import { findFellow, loadPrivatePage, openProfile, privatePageLabel } from "@/lib/people/private-page";
import { NO_NAME } from "@/lib/profiles/name";

import { FellowView } from "./fellow-view";
import { PartsView } from "./parts-view";

// Without the name: a title ends up in the browser's history.
export const metadata: Metadata = { title: "A fellow | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/**
 * One fellow, for the people who look after them: their level and entries, their homework, and their AI help. Each part asks by itself
 * whether it's for whoever is looking, so a TA has the homework alone. Without any part there's no such page.
 */
export default async function FellowPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const { user } = await requireUser(`/fellows/${encodeURIComponent(id)}`);
  const { page: _page, ...filters } = readFilters(search);
  const now = new Date();
  const found = await withViewer(async (_session, db) => {
    const { userId, publicId } = await findFellow(db, id);
    const asking = await asksForLevels(db, user, now);
    const fellow = asking && (await loadBadgeHolder(db, userId, { filters, now, ...asking }));
    // Someone who can't open the profile doesn't get the homework or the AI help either.
    const profile = publicId ? await openProfile(db, user, publicId) : null;
    const isOwn = userId === user.id;
    const parts = profile && !isOwn ? await loadPrivatePage(db, user, userId, now, getCodeUse) : null;
    return { fellow, profile, isOwn, parts, hidden: profile === null && asking !== null && asking.taught };
  });
  const { fellow, profile, isOwn, parts, hidden } = found;
  if (fellow) return <FellowView fellow={fellow} filters={filters} by={readOrder(search)} profileId={profile?.publicId ?? null} parts={parts} hidden={hidden} now={now} />;
  if (isOwn) redirect(DASHBOARD);
  if (!profile || !parts) notFound();
  return <PartsView name={profile.user.name.trim() || NO_NAME} publicId={profile.publicId} label={privatePageLabel({ homework: parts.homework !== null, helpUse: parts.helpUse !== null })!} parts={parts} now={now} />;
}
