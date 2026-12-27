import type { Metadata } from "next";

import { openAccount, type Search } from "../open-account";
import { PartnerChangesView } from "./changes-view";

export const metadata: Metadata = { title: "Changes | Your Claude account | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PartnerChangesPage({ searchParams }: { searchParams: Search }) {
  return <PartnerChangesView page={await openAccount("changes", searchParams)} />;
}
