// The first step of each page about one class: whoever opens it may mark it, or there's no such page.

import { notFound } from "next/navigation";

import type { ClassSheet } from "@/lib/attendance/marks";
import { loadClass } from "@/lib/attendance/service";
import { withHomeworkReader } from "@/lib/homework/page-access";
import { ROW_ID } from "@/lib/observability/private";

export async function openClass(id: string, page: "" | "/wheel" = ""): Promise<ClassSheet> {
  if (!ROW_ID.test(id)) notFound();
  return withHomeworkReader(`/teaching/attendance/${id}${page}`, async ({ viewer }, db) => (await loadClass(db, viewer, id, new Date())) ?? notFound());
}
