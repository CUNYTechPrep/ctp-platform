import type { Metadata } from "next";

import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { MovedParts } from "@/components/ctp/moved-parts";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { loadBackendNotices } from "@/lib/ai/partner-account";
import { getBackends } from "@/lib/ai/router-backends";
import { askedIn, unconfirmedIn } from "@/lib/attendance/service";
import { loadClassDay } from "@/lib/class-day/service";
import { DASHBOARD } from "@/lib/auth/redirect";
import { requireUser } from "@/lib/auth/session";
import { ownPages } from "@/lib/dashboard/own-pages";
import { hasPage, oldParts } from "@/lib/dashboard/pages";
import { fellowPlace } from "@/lib/homework/access";
import { loadWeeks } from "@/lib/homework/fellow";
import { flaggedSections } from "@/lib/homework/share";
import { readRuntimeEnv } from "@/lib/env";
import { hasDashboard } from "@/lib/nav/links";
import { siteMenu } from "@/lib/nav/site-menu";
import { mayBeSample, SAMPLE_PAGE, samplesOn } from "@/lib/staging/samples";
import { teamsOf } from "@/lib/teams/service";

import { openPartnerDashboard, type Search } from "../partner/open-account";
import { PartnerBar } from "../partner/partner-bar";
import { PartnerDashboard } from "../partner/partner-dashboard";
import { partnerHref } from "../partner/partner-frame";
import { UnderBar } from "../partner/trouble";
import { DashboardFrame } from "./dashboard-frame";
import { openPage } from "./open-page";
import { Overview } from "./overview";

export const metadata: Metadata = { title: "Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// Everything private about the person who's signed in, and only ever theirs. What others see is on /people/[id] (docs/profiles.md).
export default async function DashboardPage({ searchParams }: { searchParams: Search }) {
  await requireUser(DASHBOARD);
  const menu = await siteMenu();
  if (!hasDashboard(menu)) redirect("/directory");
  const { user, viewer, data: { flagged, asked, unconfirmed, ...data }, frame } = await openPage(DASHBOARD, async (db, { viewer, reader, seenBy, userId, now }) => {
    const place = fellowPlace(viewer);
    const [teams, backendNotices, flagged, asked, unconfirmed, weeks, classes] = await Promise.all([
      teamsOf(db, seenBy, getCodeUse, getBackends, now),
      loadBackendNotices(db, userId, getBackends, now),
      flaggedSections(db, viewer),
      askedIn(db, viewer),
      unconfirmedIn(db, viewer, now),
      place && loadWeeks(db, place, userId, now),
      loadClassDay(db, viewer, reader, now),
    ]);
    return { teams, backendNotices, flagged, asked, unconfirmed, weeks, classes, now };
  });
  const partner = user.roles.includes("EPL_PARTNER") ? await openPartnerDashboard(searchParams) : null;
  // Their account is what the page starts with, when being a partner is all they are here. Someone with another role has more on it, so they keep the usual bar.
  const account = partner?.page.state === "ok" ? partner.page.account : null;
  const bar = partner && account && user.roles.length === 1 ? (who: ReactNode) => <PartnerBar account={account} now={partner.now} who={who} /> : undefined;
  const canBeSomeoneElse = samplesOn(await readRuntimeEnv()) && mayBeSample(user);
  return (
    <DashboardFrame {...frame} bar={bar}>
      {partner && <UnderBar />}
      <MovedParts parts={{ ...oldParts(frame.pages, viewer), ...(partner && { "own-limit": partnerHref("limit", account?.id) }) }} />
      <Overview
        hasTeamPage={hasPage(frame.pages, "/me/team")}
        own={ownPages(user.roles, viewer, flagged, asked, unconfirmed.filter(({ id }) => !data.classes.some((one) => one.id === id)))}
        pages={[...menu.main, ...menu.more].filter(({ url }) => url !== DASHBOARD).map(({ url, title }) => ({ href: url, text: title }))}
        partner={partner && <PartnerDashboard page={partner.page} models={partner.models} teams={partner.teams} inBar={bar !== undefined} />}
        {...data}
      />
      {canBeSomeoneElse && <p className="text-sm">This is staging. To build or test what someone else sees, <Link href={SAMPLE_PAGE} className="text-link underline underline-offset-4">be a made-up person</Link>.</p>}
    </DashboardFrame>
  );
}
