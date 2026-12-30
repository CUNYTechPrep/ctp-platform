import { loadMonths, type FinishedMonth } from "@/lib/ai/account-usage";
import { BROUGHT } from "@/lib/ai/brought";
import { readBrought } from "@/lib/ai/brought-backends";
import { routerWith } from "@/lib/ai/create-router-key";
import { loadPartnerModels, type PartnerModelsPage } from "@/lib/ai/partner-models";
import { requireRole, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

/** The backends that this EPL partner brought. The owner is whoever is signed in, and the address picks nothing. */
export async function openModels(path: string): Promise<PartnerModelsPage> {
  const { user } = await requireRole(path, "EPL_PARTNER");
  const env = await readRuntimeEnv();
  return withViewer((_session, db) => loadPartnerModels(db, user.id, () => readBrought(routerWith(env, "CLASSROOM_ROUTER_BROUGHT_TOKEN"), user.id)));
}

/** What one of them used in the months before. Only for a short name from openModels(), so it's theirs. Without the ones with nothing: it may not have been there yet. */
export async function openMonths(short: string): Promise<FinishedMonth[] | null> {
  const months = await loadMonths(routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_USAGE_TOKEN"), { backend: `${BROUGHT}${short}`, since: new Date(0), now: new Date() });
  return months && months.filter((month) => month.state !== "ok" || month.tokensIn + month.tokensOut > 0);
}
