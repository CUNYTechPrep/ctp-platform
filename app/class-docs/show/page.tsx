import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/session";
import { oldAddress, type SearchParams } from "@/lib/badges/filters";
import { SHOW } from "@/lib/class-docs/parts";

export const dynamic = "force-dynamic";

/** The syllabus on a screen in class was here. It's next to the syllabus now, and that page decides who may open it. */
export default async function OldShowPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const to = oldAddress(SHOW, await searchParams);
  await requireUser(to);
  redirect(to);
}
