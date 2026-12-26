import type { Metadata } from "next";

import { loadAuditLog, toAuditFilters } from "@/lib/admin/audit-log";
import { requirePermission, withViewer } from "@/lib/auth/session";

import { AuditView } from "./audit-view";

export const metadata: Metadata = { title: "Audit log | Admin | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// Staff only: a TA who isn't on staff gets the 403 page. It only reads.
export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("/admin/audit", "audit.view");
  const filters = toAuditFilters(await searchParams);
  const page = await withViewer((_session, db) => loadAuditLog(db, filters));
  return <AuditView page={page} filters={filters} />;
}
