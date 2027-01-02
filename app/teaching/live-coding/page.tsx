import type { Metadata } from "next";

import { TeamsTabs } from "@/app/teaching/teams-tabs";
import { loadLiveLists } from "@/lib/team-plan/live-list";

import { openTeaching } from "../open-teaching";
import { LiveCodingView } from "./live-coding-view";

export const metadata: Metadata = { title: "Live coding | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** What the teams of an instructor's classes gave them to code live. */
export default async function LiveCodingPage() {
  const classes = await openTeaching("/teaching/live-coding", (db, { teaches }) => loadLiveLists(db, teaches, new Date()));
  return (
    <>
      <TeamsTabs current="/teaching/live-coding" />
      <LiveCodingView classes={classes} />
    </>
  );
}
