import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { mayGiveRole, PEOPLE_PERMISSIONS, rolesToGive } from "@/lib/admin/scope";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { INVITATION_PAGE_SIZE, invitationFormOptions, listEmailableInvitations, listInvitations } from "@/lib/invitations/service";
import { INVITATION_STATUSES, type InvitationStatus } from "@/lib/invitations/status";

import { InvitationsView, invitationsHref } from "./invitations-view";

export const metadata: Metadata = {
  title: "Invitations | Admin | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function statusFilter(value: string | undefined): InvitationStatus | undefined {
  return (INVITATION_STATUSES as readonly string[]).includes(value ?? "") ? (value as InvitationStatus) : undefined;
}

export default async function InvitationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePermission("/admin/invitations", PEOPLE_PERMISSIONS);
  const params = await searchParams;
  const status = statusFilter(first(params.status));
  const pageRaw = Number.parseInt(first(params.page) ?? "1", 10);
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 && pageRaw <= 10_000 ? pageRaw : 1;
  const now = new Date();

  const data = await withViewer(async (_session, db) => ({
    list: await listInvitations(db, { status, now, page }),
    emailable: await listEmailableInvitations(db, now),
    options: await invitationFormOptions(db),
  }));
  const { list, options } = data;
  const gives = rolesToGive(user);
  const emailable = data.emailable.filter(({ role }) => mayGiveRole(user, role));
  const pageCount = Math.max(1, Math.ceil(list.total / INVITATION_PAGE_SIZE));
  // Past the last page (for example after revoking the only row on the last page): go to the last page with rows.
  if (list.total > 0 && list.rows.length === 0) redirect(invitationsHref(status, pageCount));

  return (
    <InvitationsView
      status={status}
      list={list}
      pageCount={pageCount}
      emailable={emailable}
      options={options}
      gives={gives}
    />
  );
}
