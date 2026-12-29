import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SYLLABUS, LAST_WEEK } from "@/lib/class-docs/parts";
import type { Search } from "@/lib/homework/page-access";
import { weekParam } from "@/lib/homework/weeks";

import { openEditor } from "../../../open-editor";
import { TextEditor } from "../../../text-editor";

type Props = { params: Promise<{ week: string }>; searchParams: Promise<Search> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Edit week ${weekParam((await params).week) ?? ""} | CTP Engineering Platform` };
}

export const dynamic = "force-dynamic";

export default async function EditWeekPage({ params, searchParams }: Props) {
  const week = weekParam((await params).week);
  if (week === null || week > LAST_WEEK) notFound();
  const { key, ...editor } = await openEditor(`${SYLLABUS}/weeks/${week}/edit`, await searchParams, { kind: "WEEK", week }, SYLLABUS);
  return <TextEditor key={key} {...editor} name={`Week ${week}`} />;
}
