import type { Metadata } from "next";

import { loadOwnAdvancement } from "@/lib/badges/own";

import { openPage } from "../open-page";
import { AdvancementView } from "./advancement-view";

export const metadata: Metadata = { title: "Advancement | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnAdvancementPage() {
  const { data, frame } = await openPage("/me/advancement", async (db, { viewer, userId, now, badges }) => ({ badges, userId, now, own: await loadOwnAdvancement(db, { viewer, userId, now }) }));
  return <AdvancementView frame={frame} {...data} />;
}
