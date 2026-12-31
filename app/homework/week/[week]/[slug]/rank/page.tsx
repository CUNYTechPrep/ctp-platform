import type { Metadata } from "next";

import { RankStep } from "@/components/pitches/rank-step";

import { openStep, type StepPage } from "../open-step";

export const metadata: Metadata = { title: "Rank your choices | Homework | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function RankPage(page: StepPage) {
  const { key, props } = await openStep("rank", page);
  return (
    <div data-folds-menu>
      <RankStep key={key} {...props} />
    </div>
  );
}
