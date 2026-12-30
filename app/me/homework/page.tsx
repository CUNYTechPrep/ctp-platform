import type { Metadata } from "next";

import { HomeworkFeed } from "@/components/homework/homework-feed";
import { loadHomeworkFeed } from "@/lib/homework/feed";

import { DashboardFrame } from "../dashboard-frame";
import { openPage } from "../open-page";

export const metadata: Metadata = { title: "Homework | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnHomeworkPage() {
  const { data, frame } = await openPage("/me/homework", (db, { viewer, userId, now }) => loadHomeworkFeed(db, viewer, userId, now));
  return <DashboardFrame {...frame} who={data?.own ? "TAs and instructors of your track can read this. Your team sees whether this week's is done. CTP staff see your weekly entries once they're in, and whether each week was on time. Other fellows can't." : undefined}>{data && <HomeworkFeed feed={data} />}</DashboardFrame>;
}
