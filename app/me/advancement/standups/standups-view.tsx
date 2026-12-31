import { AdvancementCard } from "@/components/advancement/card";
import { StandupsOfSprint } from "@/components/standup/standup-to-read";
import type { OwnNotes, OwnStandups } from "@/lib/badges/own";

import { Choice } from "../../teams/choice";
import { AdvancementFrame, type AdvancementFrameProps } from "../advancement-frame";

const HERE = "/me/advancement/standups";
/** The address has the semester only when they have notes from more than one. */
const hrefOf = ({ sprint, semesterId, name }: OwnStandups) => `${HERE}?${new URLSearchParams({ sprint: `${sprint}`, ...(name !== undefined && { semester: semesterId }) })}`;
const textOf = ({ sprint, name }: OwnStandups) => `${name === undefined ? "" : `${name}, `}${sprint === 0 ? "Before Sprint 1" : `Sprint ${sprint}`}`;

/** What was written down about them at their team's standups, one sprint at a time. The newest one without a pick, or when the pick isn't there. */
export function StandupsView({ frame, picked, own: { top, sprints } }: { frame: AdvancementFrameProps; picked: { sprint?: string; semester?: string }; own: OwnNotes }) {
  const shown = sprints.find(({ sprint, semesterId }) => `${sprint}` === picked.sprint && (picked.semester === undefined || picked.semester === semesterId)) ?? sprints[0];
  return (
    <AdvancementFrame {...frame} top={top}>
      <AdvancementCard id="standups" title="What you said at standup" who="Your team sees these too" main wide>
        {shown ? (
          <>
            {sprints.length > 1 && <Choice label="Sprint" of={sprints.map((one) => ({ href: hrefOf(one), text: textOf(one), here: one === shown }))} />}
            <StandupsOfSprint sprint={shown} name={null} />
            {shown.notes.some(({ open }) => open) && <p>Does something here not match? Write your own version of that week. Both stay, and yours is first.</p>}
          </>
        ) : (
          <p className="text-muted-foreground">Nothing is here yet. What&apos;s written down about you at your team&apos;s standup in class goes here, by sprint.</p>
        )}
      </AdvancementCard>
    </AdvancementFrame>
  );
}
