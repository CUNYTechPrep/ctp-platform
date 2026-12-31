import { notFound } from "next/navigation";

import { isChangeKind } from "@/lib/ai/account-changes";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { loadPartnerPage, type PartnerPart } from "@/lib/ai/partner-account";
import { requireRole, viewerOf, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";
import { teamsOfPartner } from "@/lib/teams/service";

import { openModels } from "./models/open-models";
import type { PartnerDashboardProps } from "./partner-dashboard";
import { partnerHref } from "./partner-frame";

export type Search = Promise<Record<string, string | string[] | undefined>>;

/** What a page about an account shows, for an EPL partner and only the accounts they own. The address can pick one of those. Any other is a 404. */
export async function openAccount<Part extends PartnerPart>(part: Part, searchParams: Search, now = new Date()) {
  const { user } = await requireRole(partnerHref(part), "EPL_PARTNER");
  const params = await searchParams;
  const [account, changes] = [[params.account].flat()[0], [params.changes].flat()[0]];
  const env = await readRuntimeEnv();
  const sources = { router: routerWith(env, "CLASSROOM_ROUTER_BACKENDS_TOKEN"), usage: routerWith(env, "CLASSROOM_ROUTER_USAGE_TOKEN"), use: getCodeUse, now };
  const page = await withViewer((_session, db) => loadPartnerPage(db, { userId: user.id, part, account, changes: isChangeKind(changes) ? changes : null }, sources));
  if (page.state === "not-theirs") notFound();
  return page;
}

/** For the dashboard. The teams are only the ones staff linked them to. */
export async function openPartnerDashboard(searchParams: Search): Promise<Omit<PartnerDashboardProps, "inBar"> & { now: Date }> {
  const now = new Date();
  const viewer = viewerOf(await requireRole(partnerHref("dashboard"), "EPL_PARTNER"))!;
  const [page, models, teams] = await Promise.all([openAccount("dashboard", searchParams, now), openModels(partnerHref("dashboard")), withViewer((_session, db) => teamsOfPartner(db, viewer))]);
  return { page, models, teams, now };
}

/** Where an old address goes on to, with the account and the kind of changes it asked for. Each page checks both. */
export async function newAddress(part: PartnerPart, searchParams: Search): Promise<string> {
  const { account, changes } = await searchParams;
  return partnerHref(part, [account].flat()[0], [changes].flat()[0]);
}
