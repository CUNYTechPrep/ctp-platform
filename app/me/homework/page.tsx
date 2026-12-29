import type { Metadata } from "next";

import { HomeworkFeed } from "@/components/homework/homework-feed";
import { loadHomeworkFeed } from "@/lib/homework/feed";
import { WHO_READS_HOMEWORK } from "@/lib/homework/who-reads";

import { DashboardFrame } from "../dashboard-frame";
import { openPage } from "../open-page";

export const metadata: Metadata = { title: "Homework | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// For a fellow who was dropped, who reads what they turned in here. For everyone else in a section it's all on /homework.
export default async function OwnHomeworkPage() {
  const { data, frame } = await openPage("/me/homework", (db, { viewer, userId, now }) => loadHomeworkFeed(db, viewer, userId, now));
  return <DashboardFrame {...frame} who={data?.own ? WHO_READS_HOMEWORK : undefined}>{data && <HomeworkFeed feed={data} />}</DashboardFrame>;
}
