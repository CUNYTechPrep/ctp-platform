import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** Below CTP's own backends now. */
export default async function OldPartnersPage() {
  await requirePermission("/admin/tokens/partners", "router.accounts");
  redirect("/admin/tokens/backends#partners");
}
