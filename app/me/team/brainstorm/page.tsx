import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getRouter } from "@/lib/ai/classroom-router";
import { loadBrainstorm } from "@/lib/brainstorm/service";
import { isFlagEnabled } from "@/lib/experiments/flags";
import { getPublisher } from "@/lib/github/write";

import { openPage } from "../../open-page";
import { BrainstormView } from "./brainstorm-view";

export const metadata: Metadata = { title: "Brainstorm | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

type Search = Promise<{ team?: string | string[]; sprint?: string | string[] }>;
/** For fellows on a team whose staff turned it on, while it isn't switched off for everyone. */
export default async function BrainstormPage({ searchParams }: { searchParams: Search }) {
  const { team, sprint } = await searchParams;
  const asked = { team: typeof team === "string" ? team : null, sprint: typeof sprint === "string" && /^\d{1,2}$/.test(sprint) ? Number(sprint) : null };
  const { data, frame } = await openPage("/me/team", async (db, { userId, reader, now }) => {
    if (!(await isFlagEnabled(db, "brainstorm", { personId: userId, roles: reader.roles }))) return null;
    return loadBrainstorm(db, userId, asked, (await getRouter()) !== null, now);
  });
  if (!data || data.teams.length === 0) notFound();
  return <BrainstormView frame={frame} teams={data.teams} here={data.here} page={data.page} canPublish={(await getPublisher()) !== null} />;
}
