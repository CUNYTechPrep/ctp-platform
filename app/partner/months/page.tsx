import { redirect } from "next/navigation";

import { requireRole } from "@/lib/auth/session";

import { newAddress, type Search } from "../open-account";

export const dynamic = "force-dynamic";

/** The months are under History now. */
export default async function OldPartnerPage({ searchParams }: { searchParams: Search }) {
  await requireRole("/partner/months", "EPL_PARTNER");
  redirect(await newAddress("history", searchParams));
}
