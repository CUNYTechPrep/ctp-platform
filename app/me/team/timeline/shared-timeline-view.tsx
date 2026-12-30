import { Timeline } from "@/components/team-plan/timeline";
import type { SharedTimeline } from "@/lib/team-plan/load-timeline";
import type { Span } from "@/lib/team-plan/timeline";

import { DashboardFrame, type DashboardFrameProps } from "../../dashboard-frame";
import { Choice } from "../../teams/choice";

const PATH = "/me/team/timeline";

/** What the connected teams plan, and which feature waits for which. */
export function SharedTimelineView({ frame, shared, span }: { frame: DashboardFrameProps; shared: SharedTimeline[]; span: Span }) {
  const only = shared.length === 1 ? shared[0]! : null;
  return (
    <DashboardFrame
      {...frame}
      wide
      title={only ? `Timeline of ${only.name}` : "Timelines"}
      description={only?.about}
      back={{ href: "/me/team", text: "Your team" }}
      who="The connected teams, and the TAs, instructors and staff of their tracks. It's about features, and never says who does one. What's in another team's private repo isn't here, unless the teams share that repo."
    >
      <Choice label="Time" of={[{ href: PATH, text: "Now and next", here: span === "near" }, { href: `${PATH}?show=all`, text: "The whole semester", here: span === "all" }]} />
      {shared.map(({ team, name, about, timeline }, at) =>
        only ? (
          <Timeline key={team} id="timeline" data={timeline} span={span} />
        ) : (
          <section key={team} aria-label={name} className="grid min-w-0 gap-4">
            <p className="font-heading text-2xl font-semibold break-words">{name}<span className="block font-sans text-base font-normal text-muted-foreground">{about}</span></p>
            <Timeline id={`timeline-${at}`} of={name} data={timeline} span={span} />
          </section>
        ),
      )}
    </DashboardFrame>
  );
}
