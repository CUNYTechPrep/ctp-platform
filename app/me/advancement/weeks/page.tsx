import type { Metadata } from "next";

import { loadOwnWeeks } from "@/lib/badges/own";

import { openAdvancement } from "../open";
import { WeeksView } from "./weeks-view";

export const metadata: Metadata = { title: "Week by week | Your advancement | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnWeeksPage() {
  const { own, frame, userId, now } = await openAdvancement("/me/advancement/weeks", loadOwnWeeks);
  return <WeeksView frame={frame} userId={userId} now={now} own={own} />;
}
