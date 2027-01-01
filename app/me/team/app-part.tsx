import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { Timeline } from "@/components/team-plan/timeline";
import type { SharedTimeline } from "@/lib/team-plan/load-timeline";
import type { Span } from "@/lib/team-plan/timeline";
import type { LinkedGroup } from "@/lib/teams/linked-work";

import { TimelineSpan } from "../teams/timeline-span";
import { LinkedTeamPart } from "./linked-team";

const LIST = new Intl.ListFormat("en", { type: "conjunction" });

/** The app that a team builds with others: their pull requests, and the timeline they share. */
export function AppPart({ id, app: { name, about, others, teams }, timeline, span, address }: { id: string; app: LinkedGroup; /** Without one the team plans somewhere else. */ timeline?: SharedTimeline; span: Span; address: (span: Span) => string }) {
  return (
    <>
      <AdvancementCard id={`app-${id}`} title={`Part of ${name}`}>
        <p className="break-words"><span className="text-muted-foreground">With {LIST.format(others.map((team) => team.name))}.</span> {about}</p>
        <p>
          Look at each other&apos;s work. A review of their pull request fits Collaboration in your weekly entry, like one in your own team.{" "}
          <Link href="/docs/your-team#teams-that-yours-is-connected-with" className="text-link underline underline-offset-4">What these teams see</Link>
        </p>
        <ul aria-label={`The other teams of ${name}`} className="divide-y divide-border">{teams.map((team) => <LinkedTeamPart key={team.id} team={team} />)}</ul>
      </AdvancementCard>
      {timeline && (
        <AdvancementCard id={`timeline-of-${id}`} title={`Timeline of ${name}`} wide>
          <TimelineSpan span={span} address={address} />
          <Timeline id={`timeline-${id}`} data={timeline.timeline} span={span} />
        </AdvancementCard>
      )}
    </>
  );
}
