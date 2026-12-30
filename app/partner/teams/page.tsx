import { redirect } from "next/navigation";

import { requireRole } from "@/lib/auth/session";

import { newAddress, type Search } from "../open-account";

export const dynamic = "force-dynamic";

/** Their teams are on the dashboard now. */
export default async function OldPartnerPage({ searchParams }: { searchParams: Search }) {
  await requireRole("/partner/teams", "EPL_PARTNER");
  redirect(await newAddress("dashboard", searchParams));
}
