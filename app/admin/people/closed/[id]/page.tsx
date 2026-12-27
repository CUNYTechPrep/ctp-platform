import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { loadClosedAccount } from "@/lib/admin/closed-account";
import { requirePermission, withViewer } from "@/lib/auth/session";

import { ClosedAccountView } from "./closed-account-view";

export const metadata: Metadata = { title: "Closed account | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function ClosedAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requirePermission(`/admin/people/closed/${encodeURIComponent(id)}`, "people.closed");
  const account = await withViewer((_session, db) => loadClosedAccount(db, id));
  if (!account) notFound();
  return <ClosedAccountView account={account} />;
}
