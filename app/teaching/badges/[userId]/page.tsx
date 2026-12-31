import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/session";
import { oldAddress, type SearchParams } from "@/lib/badges/filters";

export const dynamic = "force-dynamic";

/** They're on the fellow's one page now, which decides who may open it. */
export default async function OldBadgeHolderPage({ params, searchParams }: { params: Promise<{ userId: string }>; searchParams: Promise<SearchParams> }) {
  const to = `/fellows/${encodeURIComponent((await params).userId)}`;
  await requireUser(to);
  redirect(oldAddress(to, await searchParams));
}
