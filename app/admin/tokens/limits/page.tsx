import type { Metadata } from "next";

import { OnThisPage } from "@/components/ctp/on-this-page";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { canCheck } from "@/lib/ai/limit-names";
import { readRouterLimits } from "@/lib/ai/router-limits";
import { readAccountVoices, readRouterVoices } from "@/lib/ai/router-voices";
import { requirePermission } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";
import { can } from "@/lib/permissions";

import { LimitsView } from "../limits-form";
import { TokensFrame } from "../tokens-frame";
import { VoicesView } from "../voices/voices-view";

export const metadata: Metadata = { title: "Limits and voices | AI | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function LimitsPage() {
  const { user } = await requirePermission("/admin/tokens/limits", "router.limits");
  const env = await readRuntimeEnv();
  // The same people have both today. The voices still ask for their own permission.
  const picks = can(user, "router.voices");
  const router = routerWith(env, "CLASSROOM_ROUTER_VOICES_TOKEN");
  // The keys say what holds when the limits themselves can't be read.
  const [limits, use, voices] = await Promise.all([readRouterLimits(routerWith(env, "CLASSROOM_ROUTER_LIMITS_TOKEN")), getCodeUse(), picks ? Promise.all([readRouterVoices(router), readAccountVoices(router)]) : null]);
  return (
    <TokensFrame who={user} current="/admin/tokens/limits" title="Limits and voices" description="How much one key can use, how long one request can be, and the ElevenLabs voices that fellows' apps can speak with.">
      <div className="flex flex-col gap-10">
        {voices && <OnThisPage parts={[["key-limits", "Limits"], ["voices", "Voices"]]} />}
        <LimitsView use={limits} checks={canCheck(limits)} keyParts={use.state === "ok" ? [...use.keys, ...use.models].flatMap(({ parts = [] }) => parts) : []} />
        {voices && <VoicesView use={voices[0]} account={voices[1]} />}
      </div>
    </TokensFrame>
  );
}
