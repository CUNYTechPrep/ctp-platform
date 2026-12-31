import type { Metadata } from "next";

import { openMonths, openModels } from "../models/open-models";
import { openAccount, type Search } from "../open-account";
import { UnderBar } from "../trouble";
import { PartnerHistoryView } from "./history-view";

export const metadata: Metadata = { title: "History | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function PartnerHistoryPage({ searchParams }: { searchParams: Search }) {
  const page = await openAccount("history", searchParams);
  const models = await openModels("/partner/history");
  const keys = await Promise.all((models.state === "ok" ? models.backends : []).map(async ({ short, name }) => ({ short, name, months: await openMonths(short) })));
  return <PartnerHistoryView page={page} keys={keys} keysUnavailable={models.state === "unavailable"} over={<UnderBar />} />;
}
