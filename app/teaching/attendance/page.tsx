import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { madeUpClassOn } from "@/lib/attendance/made-up-class";
import { listClasses, loadRules } from "@/lib/attendance/service";
import { readRuntimeEnv } from "@/lib/env";
import { reviewSections } from "@/lib/homework/access";
import { firstOf, withHomeworkReader, type Search } from "@/lib/homework/page-access";

import { ClassListView } from "./class-list-view";

export const metadata: Metadata = { title: "Attendance | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// The classes of one section, for its own TA and the instructors of its track. Another section's TA doesn't have it here.
export default async function AttendancePage({ searchParams }: { searchParams: Promise<Search> }) {
  const wanted = firstOf((await searchParams).section);
  const data = await withHomeworkReader("/teaching/attendance", async ({ viewer }, db) => {
    const sections = (await reviewSections(db, viewer)).filter(({ mayAnswer }) => mayAnswer);
    const section = wanted === undefined ? sections[0] : sections.find(({ slug }) => slug === wanted);
    if (!section) notFound();
    return { sections: sections.map(({ slug, name }) => ({ slug, name })), section: { slug: section.slug, name: section.name }, ...(await Promise.all([listClasses(db, section, viewer), loadRules(db, viewer, section)]).then(([classes, rules]) => ({ classes, rules: { sectionId: section.id, ...rules } }))) };
  });
  return <ClassListView {...data} now={new Date()} madeUp={madeUpClassOn(await readRuntimeEnv())} />;
}
