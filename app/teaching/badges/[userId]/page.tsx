import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FellowView } from "@/app/admin/badges/fellow-view";
import { readFilters, readOrder, type SearchParams } from "@/lib/badges/filters";
import { loadBadgeHolder } from "@/lib/badges/service";
import { loadHomeworkViewer } from "@/lib/homework/access";
import { asTeacher, loadReader } from "@/lib/team-notes/service";

import { openTeaching } from "../../open-teaching";

export const metadata: Metadata = { title: "Level and self-advocacy | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

const PATH = "/teaching/badges";

/** The same page for an instructor, about a fellow they teach now. */
export default async function TaughtBadgeHolderPage({ params, searchParams }: { params: Promise<{ userId: string }>; searchParams: Promise<SearchParams> }) {
  const [{ userId }, search] = await Promise.all([params, searchParams]);
  const { page: _page, ...filters } = readFilters(search);
  const fellow = await openTeaching(PATH, async (db, manager, user) => loadBadgeHolder(db, userId, { filters, manager, taught: true, reader: asTeacher(await loadReader(db, await loadHomeworkViewer(db, user))) }));
  if (!fellow) notFound();
  return <FellowView path={PATH} fellow={fellow} filters={filters} by={readOrder(search)} />;
}
