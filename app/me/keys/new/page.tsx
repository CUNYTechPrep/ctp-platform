import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { keyMaker, routerWith } from "@/lib/ai/create-router-key";
import { canMix } from "@/lib/ai/model-grants";
import { lastDayOfNew, loadNewKey } from "@/lib/ai/own-keys";
import { readRouterLimits } from "@/lib/ai/router-limits";
import { readRuntimeEnv } from "@/lib/env";

import { DashboardFrame } from "../../dashboard-frame";
import { openPage } from "../../open-page";
import { NewKey } from "./new-key";

export const metadata: Metadata = { title: "New key | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** Without `team` it's a key of their own. The key is only ever in the browser's memory: this page never has it. */
export default async function NewKeyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { team } = await searchParams;
  const { data, frame, now } = await openPage("/me/keys", async (db, { userId, now }) => {
    const env = await readRuntimeEnv();
    return loadNewKey(db, userId, typeof team === "string" ? team : null, { readUse: getCodeUse, readMix: () => canMix(routerWith(env, "CLASSROOM_ROUTER_USAGE_TOKEN")), readLimits: () => readRouterLimits(routerWith(env, "CLASSROOM_ROUTER_LIMITS_TOKEN")), canMake: keyMaker(env) !== null && routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN") !== null }, now);
  });
  // The page with the keys says why there can't be another one.
  if (!data) redirect("/me/keys");
  return (
    <DashboardFrame {...frame}>
      <NewKey {...data} lastDay={data.team ? null : lastDayOfNew(now)} />
    </DashboardFrame>
  );
}
