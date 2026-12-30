import { redirect } from "next/navigation";

import { requireRole } from "@/lib/auth/session";

import { newAddress, type Search } from "../open-account";

export const dynamic = "force-dynamic";

/** The changes are under History now. */
export default async function OldPartnerPage({ searchParams }: { searchParams: Search }) {
  await requireRole("/partner/changes", "EPL_PARTNER");
  redirect(await newAddress("history", searchParams));
}
