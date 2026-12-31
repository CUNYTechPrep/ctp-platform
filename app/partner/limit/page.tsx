import type { Metadata } from "next";

import { openAccount, type Search } from "../open-account";
import { UnderBar } from "../trouble";
import { PartnerLimitView } from "./limit-view";

export const metadata: Metadata = { title: "Your limit | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** Only for an EPL partner, and only for the accounts they own. The address can pick one of those. */
export default async function PartnerLimitPage({ searchParams }: { searchParams: Search }) {
  return <PartnerLimitView page={await openAccount("limit", searchParams)} over={<UnderBar />} />;
}
