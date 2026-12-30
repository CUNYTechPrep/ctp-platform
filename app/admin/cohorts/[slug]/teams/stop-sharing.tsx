"use client";

import { useRouter } from "next/navigation";

import { AskFirst } from "@/components/ctp/ask-first";
import type { TeamsPage } from "@/lib/teams/service";

import { sendTeamChange } from "../../send";

/** Takes every team out, so none of them is connected anymore. */
export function StopSharing({ page: { cohort, term }, project: { id, kind, name, about } }: { page: TeamsPage; project: TeamsPage["shared"][number] }) {
  const router = useRouter();
  return (
    <AskFirst
      doIt="Stop sharing"
      doing="Stopping..."
      name={name}
      title={`Stop sharing ${name}?`}
      body={<p>Its teams stop seeing each other right away. Nothing of a team is deleted, and you can connect them again.</p>}
      onYes={async () => {
        const sent = await sendTeamChange("/shared", { id, cohortId: cohort.id, term, kind, name, about, teams: [], stop: true }, `The teams of ${name} aren't connected anymore`);
        if (sent.ok || sent.stale) router.refresh();
        return sent.ok;
      }}
    />
  );
}
