import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/session";
import { oldAddress, type SearchParams } from "@/lib/badges/filters";

export const dynamic = "force-dynamic";

/** The list is on /fellows now, which decides who may open it. */
export default async function OldBadgesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser("/fellows");
  redirect(oldAddress("/fellows", await searchParams));
}
