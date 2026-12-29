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
  const brought = await readBrought(routerWith(env, "CLASSROOM_ROUTER_BROUGHT_TOKEN"), user.id);
  return withViewer((_session, db) => loadPartnerModels(db, user.id, brought, (routerId) => readKeyUse(env, routerId)));
}
