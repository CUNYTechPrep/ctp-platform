import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";

import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { requireRole } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Admin | CTP Spring Platform",
};

export const dynamic = "force-dynamic";

// Staff only. Redirects when signed out and shows the 403 page for any other role.
export default async function AdminPage() {
  await requireRole("/admin", "STAFF");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Admin" description="Staff tools for the spring platform." />
      <EmptyState
        icon={<ShieldCheck aria-hidden="true" />}
        title="Admin tools are not built yet"
        body="Invitations and cohort administration arrive in the profiles step. This page proves the staff guard works."
      />
    </div>
  );
}
