import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { readBrought } from "@/lib/ai/brought-backends";
import { loadFellowBackends } from "@/lib/ai/brought-keys";
import { routerAddress } from "@/lib/ai/classroom-router";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { keyMaker, routerWith } from "@/lib/ai/create-router-key";
import { canMix } from "@/lib/ai/model-grants";
import { lastDayOfNew, loadNewKey } from "@/lib/ai/own-keys";
import { readRouterLimits } from "@/lib/ai/router-limits";
import { readRuntimeEnv } from "@/lib/env";

import { DashboardFrame } from "../../dashboard-frame";
import { openPage } from "../../open-page";
import { NewKey } from "./new-key";
import { NewPartnerKey } from "./new-partner-key";

export const metadata: Metadata = { title: "New key | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** Without `team` or `partner` it's a key of their own. The key is only ever in the browser's memory: this page never has it. */
export default async function NewKeyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { team, partner } = await searchParams;
  const { data, frame, now } = await openPage("/me/ai", async (db, { keys, userId, now }) => {
    if (!keys) return null;
    const env = await readRuntimeEnv();
    const canStop = routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN") !== null;
    if (typeof partner === "string") {
      const theirs = await loadFellowBackends(db, userId, { readAll: () => readBrought(routerWith(env, "CLASSROOM_ROUTER_BACKENDS_TOKEN"), null), readUse: getCodeUse, canMake: canStop && routerWith(env, "CLASSROOM_ROUTER_SCOPES_TOKEN") !== null }, now);
      const backend = theirs.find(({ short }) => short === partner);
      const site = backend?.teams.find(({ id }) => id === team) ?? null;
      // With a team that isn't theirs there's no form, instead of one for themselves.
      return backend && (typeof team === "string" ? site?.whyNot === null : backend.whyNot === null) ? { backend, site } : null;
    }
    return loadNewKey(db, userId, typeof team === "string" ? team : null, { readUse: getCodeUse, readMix: () => canMix(routerWith(env, "CLASSROOM_ROUTER_USAGE_TOKEN")), readLimits: () => readRouterLimits(routerWith(env, "CLASSROOM_ROUTER_LIMITS_TOKEN")), canMake: keyMaker(env) !== null && canStop }, now);
  });
  // The page with the keys says why there can't be another one.
  if (!data) redirect("/me/ai#own-keys");
  const address = routerAddress(await readRuntimeEnv());
  return (
    <DashboardFrame {...frame} back={{ href: "/me/ai#own-keys", text: "Your AI" }}>
      {"backend" in data ? <NewPartnerKey backend={data.backend} team={data.site} address={address} /> : <NewKey {...data} lastDay={data.team ? null : lastDayOfNew(now)} address={address} />}
    </DashboardFrame>
  );
}
