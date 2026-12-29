import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { pageFrom, SYLLABUS } from "@/lib/class-docs/parts";
import type { Search } from "@/lib/homework/page-access";

import { openEditor } from "../../open-editor";
import { TextEditor } from "../../text-editor";

type Props = { params: Promise<{ page: string }>; searchParams: Promise<Search> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Edit ${pageFrom((await params).page)?.title.toLowerCase() ?? "a page"} | CTP Engineering Platform` };
}

export const dynamic = "force-dynamic";

export default async function EditClassPage({ params, searchParams }: Props) {
  const page = pageFrom((await params).page) ?? notFound();
  const path = `${SYLLABUS}/${page.slug}`;
  const { key, ...editor } = await openEditor(`${path}/edit`, await searchParams, { kind: page.kind, week: 0 }, path);
  return <TextEditor key={key} {...editor} name={page.title} />;
}
