"use client";

import { useRouter } from "next/navigation";

import { AskFirst } from "@/components/ctp/ask-first";
import type { TeamsPage } from "@/lib/teams/service";

import { sendTeamChange } from "../../send";

/** Takes every team out. Two of them can still be connected in another way. */
export function StopSharing({ page: { cohort, term }, project: { id, kind, name, about } }: { page: TeamsPage; project: TeamsPage["shared"][number] }) {
  const router = useRouter();
  return (
    <AskFirst
      doIt="Stop sharing"
      doing="Stopping..."
      name={name}
      title={`Stop sharing ${name}?`}
      body={<p>Its teams stop seeing each other through it right away. Two that are connected in another way too stay connected there. Nothing of a team is deleted, and you can connect them again.</p>}
      onYes={async () => {
        const sent = await sendTeamChange("/shared", { id, cohortId: cohort.id, term, kind, name, about, teams: [], stop: true }, `${name} doesn't connect its teams anymore`);
        if (sent.ok || sent.stale) router.refresh();
        return sent.ok;
      }}
    />
  );
}
