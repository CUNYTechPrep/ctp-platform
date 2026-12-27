import type { Metadata } from "next";

import { openAccount, type Search } from "../open-account";
import { PartnerFellowsView } from "./fellows-view";

export const metadata: Metadata = { title: "Fellows and teams | Your Claude account | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PartnerFellowsPage({ searchParams }: { searchParams: Search }) {
  return <PartnerFellowsView page={await openAccount("fellows", searchParams)} />;
}
