import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** Below the limits now. */
export default async function OldVoicesPage() {
  await requirePermission("/admin/tokens/voices", "router.voices");
  redirect("/admin/tokens/limits#voices");
}
