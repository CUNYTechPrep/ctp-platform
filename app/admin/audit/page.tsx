import type { Metadata } from "next";

import { loadAuditLog, toAuditFilters } from "@/lib/admin/audit-log";
import { requirePermission, withViewer } from "@/lib/auth/session";

import { AuditView } from "./audit-view";

export const metadata: Metadata = { title: "Audit log | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// A TA who isn't on staff gets the 403 page. Staff see the changes to what they look after, and an Admin sees all. It only reads.
export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePermission("/admin/audit", "audit.view");
  const filters = toAuditFilters(await searchParams);
  const page = await withViewer((_session, db) => loadAuditLog(db, user, filters));
  return <AuditView page={page} filters={filters} />;
}
