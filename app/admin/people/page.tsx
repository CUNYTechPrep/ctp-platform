import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { batchChoices } from "@/lib/admin/batch-choices";
import { listPeople, PEOPLE_PAGE_SIZE } from "@/lib/admin/people";
import { filtersFor, isFiltered, NO_FILTERS, peopleHref, readPeopleFilters } from "@/lib/admin/people-filters";
import { filterChoices, peopleWhere } from "@/lib/admin/people-search";
import { canAny, INVITE_PERMISSIONS } from "@/lib/admin/scope";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { getBackends } from "@/lib/ai/router-backends";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { loadHomeworkViewer } from "@/lib/homework/access";
import { listInvitations } from "@/lib/invitations/service";
import { can } from "@/lib/permissions";

import { PeopleView } from "./people-view";

export const metadata: Metadata = {
  title: "People | Admin | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

export default async function AdminPeoplePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePermission("/admin/people", "people.view");
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const asked = Number.parseInt(first(params.page), 10);
  const page = asked >= 1 && asked <= 10_000 ? asked : 1;
  // Closed accounts have a page of their own with what's kept, and nothing to filter by.
  const closed = first(params.show) === "closed" && can(user, "people.closed");
  const allowed = filtersFor(user, user.ownsBackend);
  const read = readPeopleFilters(params, allowed);
  const filters = closed ? { ...NO_FILTERS, q: read.q } : read;
  // Only for someone who can filter by it, and the router's answer is kept for a minute.
  const [backends, use] = await Promise.all([!closed && allowed.has("backend") ? getBackends() : null, filters.key || filters.backend ? getCodeUse() : undefined]);
  const looking = { who: user, userId: user.id, router: { use, backends: backends ?? undefined } };
  // Someone who's invited and hasn't signed in has no account to find. The filters are about accounts, so with one of those they're left out.
  const invites = canAny(user, INVITE_PERMISSIONS) && !closed && page === 1 && !isFiltered(filters);
  const { list, choices, batch, invited } = await withViewer(async (_session, db) => {
    const where = await peopleWhere(db, filters, looking);
    const [found, picks, changes, invitations] = await Promise.all([loadHomeworkViewer(db, user).then((viewer) => listPeople(db, { where, page, closed, viewer, who: user })), closed ? {} : filterChoices(db, allowed, looking), closed ? null : batchChoices(db, { who: user, userId: user.id, backends }), invites ? listInvitations(db, { status: "pending", q: filters.q, now: new Date() }) : null]);
    return { list: found, choices: picks, batch: changes, invited: invitations };
  });
  const pageCount = Math.max(1, Math.ceil(list.total / PEOPLE_PAGE_SIZE));
  if (page > pageCount) redirect(peopleHref(filters, pageCount, closed));
  return <PeopleView list={list} filters={filters} choices={choices} batch={batch} invited={invited} closed={closed} pageCount={pageCount} myId={user.id} actor={{ roles: user.roles, staffRoles: user.staffRoles, extraPermissions: user.extraPermissions }} />;
}
