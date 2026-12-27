import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { MovedParts } from "@/components/ctp/moved-parts";
import { requireRole } from "@/lib/auth/session";

import { openAccount, type Search } from "./open-account";
import { oldParts, partnerHref } from "./partner-frame";
import { PartnerView } from "./partner-view";

export const metadata: Metadata = { title: "Your Claude account | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PartnerPage({ searchParams }: { searchParams: Search }) {
  await requireRole("/partner", "EPL_PARTNER");
  const { account, changes } = await searchParams;
  // The changes were on this page before, with their filter. The other page checks both.
  if (typeof changes === "string") redirect(partnerHref("changes", typeof account === "string" ? account : undefined, changes));
  const page = await openAccount("account", searchParams);
  return (
    <>
      <MovedParts parts={oldParts(typeof account === "string" ? account : undefined)} />
      <PartnerView page={page} />
    </>
  );
}
