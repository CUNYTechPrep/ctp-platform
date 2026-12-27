import type { Metadata } from "next";

import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { keyMaker, routerWith } from "@/lib/ai/create-router-key";
import { loadOwnKeys } from "@/lib/ai/own-keys";
import { getBackends } from "@/lib/ai/router-backends";
import { readKeyUse } from "@/lib/ai/router-usage";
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
    return loadOwnKeys(db, userId, { readUse: getCodeUse, readBackends: getBackends, readKeyUse: (routerId) => readKeyUse(env, routerId), canMake: canTurnOff && keyMaker(env) !== null, canTurnOff }, now);
  });
  return (
    <DashboardFrame {...frame}>
      <OwnKeysView {...data} />
    </DashboardFrame>
  );
}
