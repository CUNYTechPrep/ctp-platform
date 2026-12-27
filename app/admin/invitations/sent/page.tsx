import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { INVITE_PERMISSIONS } from "@/lib/admin/scope";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { INVITATION_PAGE_SIZE, listInvitations } from "@/lib/invitations/service";
import { INVITATION_STATUSES, type InvitationStatus } from "@/lib/invitations/status";

import { invitationsHref, SentView } from "./sent-view";

export const metadata: Metadata = { title: "Sent invitations | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function statusFilter(value: string | undefined): InvitationStatus | undefined {
  return (INVITATION_STATUSES as readonly string[]).includes(value ?? "") ? (value as InvitationStatus) : undefined;
}

export default async function SentInvitationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePermission("/admin/invitations/sent", INVITE_PERMISSIONS);
  const params = await searchParams;
  const status = statusFilter(first(params.status));
  const pageRaw = Number.parseInt(first(params.page) ?? "1", 10);
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 && pageRaw <= 10_000 ? pageRaw : 1;
  const list = await withViewer((_session, db) => listInvitations(db, { status, now: new Date(), page }));
  const pageCount = Math.max(1, Math.ceil(list.total / INVITATION_PAGE_SIZE));
  // Past the last page (for example after revoking the only row on the last page): go to the last page with rows.
  if (list.total > 0 && list.rows.length === 0) redirect(invitationsHref(status, pageCount));
  return <SentView status={status} list={list} pageCount={pageCount} actor={{ roles: user.roles, staffRoles: user.staffRoles, extraPermissions: user.extraPermissions }} />;
}
