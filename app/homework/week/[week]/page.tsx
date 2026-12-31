import { notFound, redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/session";
import { firstOf, type Search } from "@/lib/homework/page-access";
import { weekHref, weekParam } from "@/lib/homework/weeks";

export const dynamic = "force-dynamic";

/** For old links. A week is a part of the page with all of them. */
export default async function OldWeekPage({ params, searchParams }: { params: Promise<{ week: string }>; searchParams: Promise<Search> }) {
  const week = weekParam((await params).week);
  await requireUser(week === null ? "/homework" : `/homework/week/${week}`);
  if (week === null) notFound();
  redirect(weekHref(week, firstOf((await searchParams).section)));
}
