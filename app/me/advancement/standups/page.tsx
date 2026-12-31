import type { Metadata } from "next";

import { loadOwnStandups } from "@/lib/badges/own";
import { firstOf, type Search } from "@/lib/homework/page-access";

import { openAdvancement } from "../open";
import { StandupsView } from "./standups-view";

export const metadata: Metadata = { title: "Standup notes | Your advancement | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnStandupsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { sprint, semester } = await searchParams;
  const { own, frame } = await openAdvancement("/me/advancement/standups", loadOwnStandups);
  return <StandupsView frame={frame} picked={{ sprint: firstOf(sprint), semester: firstOf(semester) }} own={own} />;
}
