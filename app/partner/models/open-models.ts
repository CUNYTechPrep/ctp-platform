import { readBrought } from "@/lib/ai/brought-backends";
import { routerWith } from "@/lib/ai/create-router-key";
import { loadPartnerModels, type PartnerModelsPage } from "@/lib/ai/partner-models";
import { readKeyUse } from "@/lib/ai/router-usage";
import { requireRole, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

/** The backends that this EPL partner brought. The owner is whoever is signed in, and the address picks nothing. */
export async function openModels(path: string): Promise<PartnerModelsPage> {
  const { user } = await requireRole(path, "EPL_PARTNER");
  const env = await readRuntimeEnv();
  // 30 days would miss the first day of a month with 31.
  return withViewer((_session, db) => loadPartnerModels(db, user.id, () => readBrought(routerWith(env, "CLASSROOM_ROUTER_BROUGHT_TOKEN"), user.id), (routerId) => readKeyUse(env, routerId, fetch, 90)));
}
