import type { Metadata } from "next";

import { ReadStep } from "@/components/pitches/read-step";

import { openStep, type StepPage } from "../open-step";

export const metadata: Metadata = { title: "Read the pitches | Homework | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function ReadPitchesPage(page: StepPage) {
  const { key, props, show, over } = await openStep("read", page);
  return (
    <div data-folds-menu>
      <ReadStep key={key} {...props} show={show} over={over} />
    </div>
  );
}
