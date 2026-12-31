import { redirect } from "next/navigation";

import { toUsageFilters, usageHref } from "@/lib/ai/usage-table";
import { requirePermission } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** A part of the page about use now. */
export default async function OldPlatformAiPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("/admin/tokens/homework", "tokens.view");
  redirect(`${usageHref(toUsageFilters({ days: (await searchParams).days }))}#platform-ai`);
}
