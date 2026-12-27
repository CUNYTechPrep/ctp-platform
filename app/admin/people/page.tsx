import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { listPeople, PEOPLE_PAGE_SIZE } from "@/lib/admin/people";
import { requireRole, withViewer } from "@/lib/auth/session";
import { loadHomeworkViewer } from "@/lib/homework/access";

import { peopleHref, PeopleView } from "./people-view";

export const metadata: Metadata = {
  title: "People | Admin | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

export default async function AdminPeoplePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requireRole("/admin/people", "STAFF");
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const q = first(params.q).trim().slice(0, 80);
  const asked = Number.parseInt(first(params.page), 10);
  const page = asked >= 1 && asked <= 10_000 ? asked : 1;
  const closed = first(params.show) === "closed";
  const list = await withViewer(async (_session, db) => listPeople(db, { q, page, closed, viewer: await loadHomeworkViewer(db, user) }));
  const pageCount = Math.max(1, Math.ceil(list.total / PEOPLE_PAGE_SIZE));
  if (page > pageCount) redirect(peopleHref(q, pageCount, closed));
  return <PeopleView list={list} q={q} closed={closed} pageCount={pageCount} myId={user.id} />;
}
