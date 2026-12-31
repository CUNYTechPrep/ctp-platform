import type { Metadata } from "next";

import { loadOwnBadgesAndKudos } from "@/lib/badges/own";

import { openAdvancement } from "../open";
import { BadgesView } from "./badges-view";

export const metadata: Metadata = { title: "Badges and kudos | Your advancement | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnBadgesPage() {
  const { own, frame, badges, onTeam } = await openAdvancement("/me/advancement/badges", loadOwnBadgesAndKudos);
  return <BadgesView frame={frame} badges={badges} onTeam={onTeam} own={own} />;
}
