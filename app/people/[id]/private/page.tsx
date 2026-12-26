import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { DASHBOARD } from "@/lib/auth/redirect";
import { requireUser, withViewer } from "@/lib/auth/session";
import { loadPrivatePage, openProfile, privatePageLabel } from "@/lib/people/private-page";
import { NO_NAME } from "@/lib/profiles/name";

import { PrivateView } from "./private-view";

export const metadata: Metadata = { title: "A fellow's private page | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// A fellow's homework and AI help, for the people who look after them. Everyone else gets
// the same 404 as for an address that doesn't exist.
export default async function PrivatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user } = await requireUser(`/people/${encodeURIComponent(id)}/private`);
  const now = new Date();
  const found = await withViewer(async (_session, db) => {
    const row = await openProfile(db, user, id);
    if (!row) return null;
    if (row.userId === user.id) return "own";
    const parts = await loadPrivatePage(db, user, row.userId, now, getCodeUse);
    return parts && { row, parts };
  });
  if (!found) notFound();
  if (found === "own") redirect(DASHBOARD);

  const { row, parts } = found;
  const label = privatePageLabel({ homework: parts.homework !== null, helpUse: parts.helpUse !== null })!;
  return <PrivateView name={row.user.name.trim() || NO_NAME} publicId={row.publicId} label={label} parts={parts} now={now} />;
}
