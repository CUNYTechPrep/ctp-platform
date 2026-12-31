import type { Metadata } from "next";

import { AboutStep } from "@/components/pitches/about-step";

import { openStep, type StepPage } from "../open-step";

export const metadata: Metadata = { title: "About you | Homework | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function AboutYouPage(page: StepPage) {
  const { key, props } = await openStep("about-you", page);
  return (
    <div data-folds-menu>
      <AboutStep key={key} {...props} />
    </div>
  );
}
