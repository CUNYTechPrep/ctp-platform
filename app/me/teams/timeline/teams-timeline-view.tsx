import { EmptyState } from "@/components/ctp/empty-state";
import { Timeline } from "@/components/team-plan/timeline";
import type { BoardPlace } from "@/lib/team-badges/access";
import type { PlaceTimeline } from "@/lib/team-plan/load-timeline";
import type { Span } from "@/lib/team-plan/timeline";

import { DashboardFrame, type DashboardFrameProps } from "../../dashboard-frame";
import { Choice } from "../choice";

const address = (place: BoardPlace, section: string | null, span: Span) => `/me/teams/timeline?${new URLSearchParams({ board: place.id, ...(section && { section }), ...(span === "all" && { show: "all" }) })}`;

/** What the teams of a track plan, and which feature waits for which. From A to Z, without a ranking. */
export function TeamsTimelineView({ frame, places, of: { place, sections, section, timeline }, span }: { frame: DashboardFrameProps; places: BoardPlace[]; of: PlaceTimeline; span: Span }) {
  return (
    <DashboardFrame
      {...frame}
      wide
      title="Timeline of the teams"
      description={`What the teams of ${place.name} plan, and what waits for what.`}
      back={{ href: `/me/teams/work?board=${encodeURIComponent(place.id)}`, text: "Who's doing what" }}
      who="Only the TAs, instructors and staff of this track can open this page. Teams that share a project see each other's features, without what's in a private repo, unless they share that repo."
    >
      {places.length > 1 && <Choice label="Cohort and track" of={places.map((one) => ({ href: address(one, null, span), text: one.name, here: one.id === place.id }))} />}
      {sections.length > 1 && <Choice label="Section" of={[{ id: null, name: "All sections" }, ...sections].map(({ id, name }) => ({ href: address(place, id, span), text: name, here: id === section }))} />}
      <Choice label="Time" of={(["near", "all"] as const).map((one) => ({ href: address(place, section, one), text: one === "near" ? "Now and next" : "The whole semester", here: one === span }))} />
      {timeline.teams.length === 0 ? <EmptyState title="No teams yet" body="They're here once this section has teams and classes." /> : <Timeline id="timeline" data={timeline} span={span} />}
    </DashboardFrame>
  );
}
