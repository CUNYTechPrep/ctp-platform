import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getRouter } from "@/lib/ai/classroom-router";
import { loadBrainstorm } from "@/lib/brainstorm/service";
import { isFlagEnabled } from "@/lib/experiments/flags";

import { openPage } from "../../open-page";
import { BrainstormView } from "./brainstorm-view";

export const metadata: Metadata = { title: "Brainstorm | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** For fellows on a team whose staff turned it on, while it isn't switched off for everyone. */
export default async function BrainstormPage({ searchParams }: { searchParams: Promise<{ team?: string | string[] }> }) {
  const { team } = await searchParams;
  const { data, frame } = await openPage("/me/team", async (db, { userId, reader, now }) => {
    if (!(await isFlagEnabled(db, "brainstorm", { personId: userId, roles: reader.roles }))) return null;
    const loaded = await loadBrainstorm(db, userId, typeof team === "string" ? team : null, (await getRouter()) !== null, now);
    return loaded && { ...loaded, userId };
  });
  if (!data?.page) notFound();
  return <BrainstormView frame={frame} teams={data.teams} page={data.page} userId={data.userId} />;
}
