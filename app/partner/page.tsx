import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { requireRole } from "@/lib/auth/session";

import { newAddress, type Search } from "./open-account";

export const metadata: Metadata = { title: "Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** The account was a page of its own. It's on the dashboard now, and what was changed on it is under History. */
export default async function OldPartnerPage({ searchParams }: { searchParams: Search }) {
  await requireRole("/partner", "EPL_PARTNER");
  redirect(await newAddress("changes" in (await searchParams) ? "history" : "dashboard", searchParams));
}
