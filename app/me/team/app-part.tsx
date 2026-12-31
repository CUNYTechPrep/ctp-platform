import Link from "next/link";

import { Timeline } from "@/components/team-plan/timeline";
import type { SharedTimeline } from "@/lib/team-plan/load-timeline";
import type { Span } from "@/lib/team-plan/timeline";
import type { LinkedGroup } from "@/lib/teams/linked-work";

import { TimelineSpan } from "../teams/timeline-span";
import { LinkedTeamPart } from "./linked-team";

const LIST = new Intl.ListFormat("en", { type: "conjunction" });

export type TimelineShown = { /** The part starts open. */ open: boolean; span: Span; address: (span: Span) => string };

/** The app that a team builds with others. Its line is always there, and the other teams and the timeline open under it. */
export function AppPart({ id, app: { name, about, others, teams }, timeline, shown: { open, span, address }, only }: { id: string; app: LinkedGroup; /** Without one the team plans somewhere else. */ timeline?: SharedTimeline; shown: TimelineShown; /** It's the only one on the page. */ only: boolean }) {
  return (
    <details open={open} className="min-w-0 rounded-xl border border-border bg-card p-5 text-card-foreground sm:px-6">
      <summary className="cursor-pointer break-words">
        <h2 className="inline font-heading text-xl font-semibold">Part of {name}</h2>{" "}
        <span className="text-muted-foreground">with {LIST.format(others.map((team) => team.name))}. {timeline ? "Their pull requests and the shared timeline" : "Their pull requests"}</span>
      </summary>
      <div className="mt-5 grid min-w-0 gap-8">
        <p className="break-words">{about}</p>
        <div className="grid gap-4">
          <p>
            Look at each other&apos;s work. A review of their pull request fits Collaboration in your weekly entry, like one in your own team.{" "}
            <Link href="/docs/your-team#teams-that-yours-is-connected-with" className="text-link underline underline-offset-4">What these teams see</Link>
          </p>
          <ul aria-label={`The other teams of ${name}`} className="divide-y divide-border">{teams.map((team) => <LinkedTeamPart key={team.id} team={team} />)}</ul>
        </div>
        {timeline && (
          <div role="group" aria-label={`Timeline of ${name}`} className="grid min-w-0 gap-4">
            <h2 className="font-heading text-xl font-semibold">Timeline{!only && ` of ${name}`}</h2>
            <TimelineSpan span={span} address={address} />
            <Timeline id={`timeline-${id}`} of={only ? undefined : name} data={timeline.timeline} span={span} />
          </div>
        )}
      </div>
    </details>
  );
}
