import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { mayGiveRole, PEOPLE_PERMISSIONS, rolesToGive } from "@/lib/admin/scope";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { invitationFormOptions, listEmailableInvitations } from "@/lib/invitations/service";

import { InviteView } from "./invite-view";

export const metadata: Metadata = {
  title: "Invitations | Admin | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

export default async function InvitationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePermission("/admin/invitations", PEOPLE_PERMISSIONS);
  const { status, page } = await searchParams;
  // The list was on this page before. The other page checks both again.
  const old = new URLSearchParams([["status", status], ["page", page]].flatMap(([name, value]) => (typeof name === "string" && typeof value === "string" ? [[name, value]] : [])));
  if (old.size > 0) redirect(`/admin/invitations/sent?${old}`);
  const { emailable, options } = await withViewer(async (_session, db) => ({ emailable: await listEmailableInvitations(db, new Date()), options: await invitationFormOptions(db) }));
  return <InviteView emailable={emailable.filter(({ role }) => mayGiveRole(user, role))} options={options} gives={rolesToGive(user)} />;
}
