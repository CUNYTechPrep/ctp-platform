import type { Metadata } from "next";

import { OnThisPage } from "@/components/ctp/on-this-page";
import { BackendNotice } from "@/components/ctp/partner-notice";
import { WhoSeesIt } from "@/components/ctp/who-sees-it";
import { AgentLogs } from "@/components/homework/agent-logs";
import { HelpUseSection, TeamLimitsSection } from "@/components/homework/help-use";
import { readBrought } from "@/lib/ai/brought-backends";
import { loadFellowBackends } from "@/lib/ai/brought-keys";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { keyMaker, routerWith } from "@/lib/ai/create-router-key";
import { loadHelpUse } from "@/lib/ai/help-use";
import { loadOwnKeys, loadTeamLimits } from "@/lib/ai/own-keys";
import { loadBackendNotices } from "@/lib/ai/partner-account";
import { getBackends } from "@/lib/ai/router-backends";
import { readKeyUse } from "@/lib/ai/router-usage";
import type { Db } from "@/lib/auth/store";
import { readRuntimeEnv } from "@/lib/env";
import { fellowPlace } from "@/lib/homework/access";
import { loadHomeworkFeed } from "@/lib/homework/feed";
import { loadAgentLogs } from "@/lib/homework/load-agent-logs";

import { DashboardFrame } from "../dashboard-frame";
import { OwnKeysView } from "../keys/own-keys-view";
import { openPage } from "../open-page";

export const metadata: Metadata = { title: "Your AI | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

type ReadUse = typeof getCodeUse;

async function loadKeys(db: Db, userId: string, now: Date, readUse: ReadUse) {
  const env = await readRuntimeEnv();
  const canTurnOff = routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN") !== null;
  const backends = await loadFellowBackends(db, userId, { readAll: () => readBrought(routerWith(env, "CLASSROOM_ROUTER_BACKENDS_TOKEN"), null), readUse, canMake: canTurnOff && routerWith(env, "CLASSROOM_ROUTER_SCOPES_TOKEN") !== null }, now);
  const keys = await loadOwnKeys(db, userId, { readUse, readBackends: getBackends, readKeyUse: (routerId) => readKeyUse(env, routerId), canMake: canTurnOff && keyMaker(env) !== null, canTurnOff }, now);
  return { ...keys, backends };
}

/** What a fellow in a section has here, and nobody else. The logs themselves are in their own browser: this only has the names and links for them. */
async function loadHelp(db: Db, { reader, viewer, userId, now }: Parameters<Parameters<typeof openPage>[1]>[1], readUse: ReadUse) {
  const [use, notices, teams, feed] = await Promise.all([loadHelpUse(db, reader, userId, now, readUse), loadBackendNotices(db, userId, getBackends, now), loadTeamLimits(db, userId, readUse, now), loadHomeworkFeed(db, viewer, userId, now)]);
  return { use, notices, teams, logs: await loadAgentLogs(db, feed, userId, now) };
}

/** Everything about someone's own AI. The parts aren't seen by the same people, so each says who sees it. */
export default async function OwnAiPage() {
  const { data: { help, keys }, frame, now } = await openPage("/me/ai", async (db, about) => {
    // The parts load at the same time, and all need the same answer from the router.
    let asked: ReturnType<ReadUse> | undefined;
    const readUse = () => (asked ??= getCodeUse());
    const [help, keys] = await Promise.all([fellowPlace(about.viewer) ? loadHelp(db, about, readUse) : null, about.keys ? loadKeys(db, about.userId, about.now, readUse) : null]);
    return { help, keys };
  });
  const parts = [help?.use && (["ai-help", "AI help"] as const), help && help.teams.length > 0 && (["team-limits", "Team limits"] as const), keys && (["own-keys", "Keys"] as const), help?.logs && (["agent-logs", "Agent logs"] as const)].filter((part) => !!part);
  return (
    <DashboardFrame {...frame} wide who={null}>
      {parts.length > 1 && <OnThisPage parts={parts} />}
      {help && (
        <>
          <BackendNotice notices={help.notices} />
          {help.use && <HelpUseSection use={help.use} now={now} />}
          <TeamLimitsSection teams={help.teams} />
        </>
      )}
      {keys && <OwnKeysView {...keys} limitsElsewhere={help !== null} note={<WhoSeesIt quiet open>CTP staff can see your keys and how much they&apos;re used, and your team sees the team&apos;s. Your instructors see that your team has a key, and if it&apos;s on. Nobody can see the key itself again, you included.</WhoSeesIt>} />}
      {help?.logs && <AgentLogs logs={help.logs} />}
    </DashboardFrame>
  );
}
