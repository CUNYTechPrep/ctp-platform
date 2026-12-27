import type { Metadata } from "next";

import { openAccount, type Search } from "../open-account";
import { PartnerMonthsView } from "./months-view";

export const metadata: Metadata = { title: "Months before | Your Claude account | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PartnerMonthsPage({ searchParams }: { searchParams: Search }) {
  return <PartnerMonthsView page={await openAccount("months", searchParams)} />;
}
