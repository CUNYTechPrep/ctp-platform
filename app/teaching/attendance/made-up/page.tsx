import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { madeUpClassOn } from "@/lib/attendance/made-up-class";
import { CLASS_MINUTES } from "@/lib/attendance/made-up-meeting";
import { readRuntimeEnv } from "@/lib/env";
import { reviewSections } from "@/lib/homework/access";
import { withHomeworkReader } from "@/lib/homework/page-access";

import { MadeUpClassView } from "./made-up-class-view";

export const metadata: Metadata = { title: "A made-up class | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// The page of a class with a meeting that plays by itself, for whoever has classes to mark. It's not there on production.
export default async function MadeUpClassPage() {
  if (!madeUpClassOn(await readRuntimeEnv())) notFound();
  await withHomeworkReader("/teaching/attendance/made-up", async ({ viewer }, db) => {
    if (!(await reviewSections(db, viewer)).some(({ mayAnswer }) => mayAnswer)) notFound();
  });
  // It ends about now, so the page takes the class as one that has started.
  return <MadeUpClassView startsAt={new Date(Math.floor(Date.now() / 60_000 - CLASS_MINUTES) * 60_000).toISOString()} />;
}
