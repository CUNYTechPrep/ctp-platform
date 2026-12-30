import type { Metadata } from "next";

import { BackendNotice } from "@/components/ctp/partner-notice";
import { HelpUseSection, TeamLimitsSection } from "@/components/homework/help-use";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { loadHelpUse } from "@/lib/ai/help-use";
import { loadTeamLimits } from "@/lib/ai/own-keys";
import { loadBackendNotices } from "@/lib/ai/partner-account";
import { getBackends } from "@/lib/ai/router-backends";

import { DashboardFrame } from "../dashboard-frame";
import { openPage } from "../open-page";

export const metadata: Metadata = { title: "AI help | Your dashboard | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function OwnHelpPage() {
  const { data, frame, now } = await openPage("/me/ai-help", async (db, { reader, userId, now }) => {
    const [use, backendNotices, teams] = await Promise.all([loadHelpUse(db, reader, userId, now, getCodeUse), loadBackendNotices(db, userId, getBackends, now), loadTeamLimits(db, userId, getCodeUse, now)]);
    return { use, backendNotices, teams };
  });
  return (
    <DashboardFrame {...frame} wide who={data.teams.length > 0 ? "You and CTP staff can see this, and your team sees the team's keys." : "You and CTP staff can see this."}>
      <BackendNotice notices={data.backendNotices} />
      {data.use && <HelpUseSection use={data.use} now={now} />}
      <TeamLimitsSection teams={data.teams} />
    </DashboardFrame>
  );
}
