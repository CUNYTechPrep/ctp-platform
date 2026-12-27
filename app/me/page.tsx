import type { Metadata } from "next";

import { MovedParts } from "@/components/ctp/moved-parts";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { loadPartnerNotice } from "@/lib/ai/partner-account";
import { getBackends } from "@/lib/ai/router-backends";
import { signInWords } from "@/lib/auth/policy";
import { DASHBOARD } from "@/lib/auth/redirect";
import { avatarSrc } from "@/lib/avatars/keys";
import { oldParts } from "@/lib/dashboard/pages";
import { roleCards } from "@/lib/dashboard/role-cards";
import { flaggedSections } from "@/lib/homework/share";
import { teamsOf } from "@/lib/teams/service";

import { DashboardFrame } from "./dashboard-frame";
import { openPage } from "./open-page";
import { Overview } from "./overview";

export const metadata: Metadata = { title: "Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

// Everything private about the person who's signed in, and only ever theirs. What others see is on /people/[id] (docs/profiles.md).
export default async function DashboardPage() {
  const { user, profile, viewer, data, frame } = await openPage(DASHBOARD, async (db, { viewer, userId, now }) => {
    const [teams, partnerNotice, flagged] = await Promise.all([
      teamsOf(db, userId, getCodeUse, now),
      loadPartnerNotice(db, userId, getBackends, now),
      flaggedSections(db, viewer),
    ]);
    return { teams, partnerNotice, flagged };
  });
  return (
    <DashboardFrame {...frame}>
      <MovedParts parts={oldParts(frame.pages)} />
      <Overview
        name={user.name.trim() || user.email}
        email={user.email}
        avatarSrc={avatarSrc({ avatarKey: profile.avatarKey }, user.image)}
        roles={user.roles}
        signIn={signInWords(user.roles, user.githubLogin)}
        cards={roleCards(user.roles, viewer, data.flagged)}
        teams={data.teams}
        partnerNotice={data.partnerNotice}
      />
    </DashboardFrame>
  );
}
