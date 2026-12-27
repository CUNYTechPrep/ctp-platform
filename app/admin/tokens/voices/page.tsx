import type { Metadata } from "next";

import { routerWith } from "@/lib/ai/create-router-key";
import { readAccountVoices, readRouterVoices } from "@/lib/ai/router-voices";
import { requirePermission } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

import { TokensFrame } from "../tokens-frame";
import { VoicesView } from "./voices-view";

export const metadata: Metadata = { title: "Voices | Tokens | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function VoicesPage() {
  const { user } = await requirePermission("/admin/tokens/voices", "router.voices");
  const router = routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_VOICES_TOKEN");
  const [voices, account] = await Promise.all([readRouterVoices(router), readAccountVoices(router)]);
  return (
    <TokensFrame who={user} current="/admin/tokens/voices" title="Voices" description="The ElevenLabs voices that fellows' apps can speak with.">
      <VoicesView use={voices} account={account} />
    </TokensFrame>
  );
}
