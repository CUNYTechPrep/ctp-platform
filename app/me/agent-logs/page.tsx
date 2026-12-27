import type { Metadata } from "next";

import { AgentLogs } from "@/components/homework/agent-logs";
import { loadHomeworkFeed } from "@/lib/homework/feed";
import { loadAgentLogs } from "@/lib/homework/load-agent-logs";

import { DashboardFrame } from "../dashboard-frame";
import { openPage } from "../open-page";

export const metadata: Metadata = { title: "Agent logs | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// The logs themselves are in the fellow's own browser. This only has the names and links for them.
export default async function OwnLogsPage() {
  const { data, frame } = await openPage("/me/agent-logs", async (db, { viewer, userId, now }) => loadAgentLogs(db, await loadHomeworkFeed(db, viewer, userId, now), userId, now));
  return <DashboardFrame {...frame}>{data && <AgentLogs logs={data} />}</DashboardFrame>;
}
