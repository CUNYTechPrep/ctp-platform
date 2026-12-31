import type { Metadata } from "next";

import { loadOwnLevel } from "@/lib/badges/own";

import { openAdvancement } from "./open";
import { LevelView } from "./level-view";

export const metadata: Metadata = { title: "Your level | Your advancement | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnLevelPage() {
  const { own, frame } = await openAdvancement("/me/advancement", loadOwnLevel);
  return <LevelView frame={frame} own={own} />;
}
