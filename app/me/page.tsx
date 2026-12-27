import type { Metadata } from "next";

import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { loadHelpUse } from "@/lib/ai/help-use";
import { loadPartnerNotice } from "@/lib/ai/partner-account";
import { getBackends } from "@/lib/ai/router-backends";
import { signInWords } from "@/lib/auth/policy";
import { DASHBOARD } from "@/lib/auth/redirect";
import { requireUser, withViewer } from "@/lib/auth/session";
import { avatarSrc } from "@/lib/avatars/keys";
import { badgesOnProfile, isOnLadder } from "@/lib/badges/badges";
import { roleCards } from "@/lib/dashboard/role-cards";
import { loadHomeworkViewer } from "@/lib/homework/access";
import { loadHomeworkFeed } from "@/lib/homework/feed";
import { flaggedSections } from "@/lib/homework/share";
import { loadAgentLogs } from "@/lib/homework/load-agent-logs";

import { teamsOf } from "@/lib/teams/service";

import { DashboardView } from "./dashboard-view";

export const metadata: Metadata = {
  title: "Your dashboard | CTP Engineering Platform",
};

export const dynamic = "force-dynamic";

// Everything private about the person who's signed in, and only ever theirs: there's no id
// in the address. What others see is on /people/[id] (docs/profiles.md).
export default async function DashboardPage() {
  const { user, profile } = await requireUser(DASHBOARD);
  const now = new Date();
  const { viewer, homework, agentLogs, helpUse, partnerNotice, rows, cohorts, teams, flagged } = await withViewer(async (_session, db) => {
    const viewer = await loadHomeworkViewer(db, user, now);
    const [homework, helpUse, partnerNotice, rows, cohorts, teams, flagged] = await Promise.all([
      loadHomeworkFeed(db, viewer, user.id, now),
      loadHelpUse(db, user, user.id, now, getCodeUse),
      loadPartnerNotice(db, user.id, getBackends),
      db.badge.findMany({ where: { userId: user.id }, select: { kind: true, level: true, shown: true } }),
      db.cohortMembership.findMany({ where: { userId: user.id }, select: { role: true } }),
      teamsOf(db, user.id, getCodeUse, now),
      flaggedSections(db, viewer),
    ]);
    return { viewer, homework, helpUse, partnerNotice, rows, cohorts, teams, flagged, agentLogs: await loadAgentLogs(db, homework, user.id, now) };
  });

  return (
    <DashboardView
      name={user.name.trim() || user.email}
      email={user.email}
      avatarSrc={avatarSrc({ avatarKey: profile.avatarKey }, user.image)}
      roles={user.roles}
      signIn={signInWords(user.roles, user.githubLogin)}
      publicId={profile.publicId}
      cards={roleCards(user.roles, viewer, flagged)}
      badges={badgesOnProfile(rows, { isOwner: true, onLadder: isOnLadder(user.roles, cohorts.map(({ role }) => role)) })}
      homework={homework}
      agentLogs={agentLogs}
      helpUse={helpUse}
      partnerNotice={partnerNotice}
      teams={teams}
      now={now}
    />
  );
}
