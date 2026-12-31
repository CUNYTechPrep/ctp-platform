import { redirect } from "next/navigation";

import { requirePermission } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** Was a list of links. Everything on it is in the menu now, and everyone on staff has People. */
export default async function AdminPage() {
  await requirePermission("/admin", "admin.open");
  redirect("/admin/people");
}
