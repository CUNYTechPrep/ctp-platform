import type { Metadata } from "next";

import { readBrought } from "@/lib/ai/brought-backends";
import { loadFellowBackends } from "@/lib/ai/brought-keys";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { keyMaker, routerWith } from "@/lib/ai/create-router-key";
import { loadOwnKeys } from "@/lib/ai/own-keys";
import { getBackends } from "@/lib/ai/router-backends";
import { readKeyUse } from "@/lib/ai/router-usage";
import { hasPage } from "@/lib/dashboard/pages";
import { readRuntimeEnv } from "@/lib/env";

import { DashboardFrame } from "../dashboard-frame";
import { openPage } from "../open-page";
import { OwnKeysView } from "./own-keys-view";

export const metadata: Metadata = { title: "Keys | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnKeysPage() {
  const { data, frame } = await openPage("/me/keys", async (db, { userId, now }) => {
    const env = await readRuntimeEnv();
    const canTurnOff = routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN") !== null;
    const backends = await loadFellowBackends(db, userId, { readAll: () => readBrought(routerWith(env, "CLASSROOM_ROUTER_BACKENDS_TOKEN"), null), readUse: getCodeUse, canMake: canTurnOff && routerWith(env, "CLASSROOM_ROUTER_SCOPES_TOKEN") !== null }, now);
    const keys = await loadOwnKeys(db, userId, { readUse: getCodeUse, readBackends: getBackends, readKeyUse: (routerId) => readKeyUse(env, routerId), canMake: canTurnOff && keyMaker(env) !== null, canTurnOff }, now);
    return { ...keys, backends };
  });
  return (
    <DashboardFrame {...frame} who="CTP staff can see your keys and how much they're used, and your team sees the team's. Your instructors see that your team has a key, and if it's on. Nobody can see the key itself again, you included.">
      <OwnKeysView {...data} limitsElsewhere={hasPage(frame.pages, "/me/ai-help")} />
    </DashboardFrame>
  );
}
