import { notFound } from "next/navigation";

import { isChangeKind } from "@/lib/ai/account-changes";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { loadPartnerPage, type PartnerPart } from "@/lib/ai/partner-account";
import { requireRole, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";

import { partnerHref } from "./partner-frame";

export type Search = Promise<Record<string, string | string[] | undefined>>;

/** Opens one page about an account, for an EPL partner and only the accounts they own. The address can pick one of those. Any other is a 404. */
export async function openAccount<Part extends PartnerPart>(part: Part, searchParams: Search) {
  const { user } = await requireRole(partnerHref(part), "EPL_PARTNER");
  const params = await searchParams;
  const [account, changes] = [[params.account].flat()[0], [params.changes].flat()[0]];
  const env = await readRuntimeEnv();
  const sources = { router: routerWith(env, "CLASSROOM_ROUTER_BACKENDS_TOKEN"), usage: routerWith(env, "CLASSROOM_ROUTER_USAGE_TOKEN"), use: getCodeUse, now: new Date() };
  const page = await withViewer((_session, db) => loadPartnerPage(db, { userId: user.id, part, account, changes: isChangeKind(changes) ? changes : null }, sources));
  if (page.state === "not-theirs") notFound();
  return page;
}
