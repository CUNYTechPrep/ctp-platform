import type { Metadata } from "next";

import Link from "next/link";

import { MovedParts } from "@/components/ctp/moved-parts";
import { teachesNow } from "@/lib/admin/managers";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { loadBackendNotices } from "@/lib/ai/partner-account";
import { getBackends } from "@/lib/ai/router-backends";
import { hasApp } from "@/lib/auth/authenticator";
import { canUseBoth, signInWords } from "@/lib/auth/policy";
import { askedIn, unconfirmedIn } from "@/lib/attendance/service";
import { DASHBOARD } from "@/lib/auth/redirect";
import { avatarSrc } from "@/lib/avatars/keys";
import { oldParts } from "@/lib/dashboard/pages";
import { roleCards } from "@/lib/dashboard/role-cards";
import { flaggedSections } from "@/lib/homework/share";
import { readRuntimeEnv } from "@/lib/env";
import { mayBeSample, SAMPLE_PAGE, samplesOn } from "@/lib/staging/samples";
import { teamsOf } from "@/lib/teams/service";

import { DashboardFrame } from "./dashboard-frame";
import { openPage } from "./open-page";
import { Overview } from "./overview";

export const metadata: Metadata = { title: "Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// Everything private about the person who's signed in, and only ever theirs. What others see is on /people/[id] (docs/profiles.md).
export default async function DashboardPage() {
  const { user, profile, viewer, data: { flagged, manages, asked, unconfirmed, connected, ...data }, frame } = await openPage(DASHBOARD, async (db, { viewer, seenBy, userId, now }) => {
    const [teams, backendNotices, flagged, manages, asked, unconfirmed, connected] = await Promise.all([
      teamsOf(db, seenBy, getCodeUse, getBackends, now),
      loadBackendNotices(db, userId, getBackends, now),
      flaggedSections(db, viewer),
      teachesNow(db, userId, now),
      askedIn(db, viewer),
      unconfirmedIn(db, viewer, now),
      hasApp(db, userId),
    ]);
    return { teams, backendNotices, flagged, manages: manages.length > 0, asked, unconfirmed, connected };
  });
  const canBeSomeoneElse = samplesOn(await readRuntimeEnv()) && mayBeSample(user);
  return (
    <DashboardFrame {...frame}>
      <MovedParts parts={oldParts(frame.pages)} />
      <Overview
        name={user.name.trim() || user.email}
        email={user.email}
        avatarSrc={avatarSrc({ avatarKey: profile.avatarKey }, user.image)}
        roles={user.roles}
        signIn={signInWords(user.roles, user.githubLogin, connected)}
        app={canUseBoth(user.roles) ? (connected ? "connected" : "none") : undefined}
        cards={roleCards(user.roles, viewer, flagged, manages, asked, unconfirmed)}
        {...data}
      />
      {canBeSomeoneElse && <p className="text-sm">This is staging. To build or test what someone else sees, <Link href={SAMPLE_PAGE} className="text-link underline underline-offset-4">be a made-up person</Link>.</p>}
    </DashboardFrame>
  );
}
