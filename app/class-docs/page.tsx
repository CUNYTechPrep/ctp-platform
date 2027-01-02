import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/session";
import { oldAddress, type SearchParams } from "@/lib/badges/filters";
import { SYLLABUS } from "@/lib/class-docs/parts";

export const dynamic = "force-dynamic";

/** The syllabus was here. It has a page of its own now, which decides who may open it. */
export default async function OldSyllabusPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const to = oldAddress(SYLLABUS, await searchParams);
  await requireUser(to);
  redirect(to);
}
