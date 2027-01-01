import { AdvancementCard, More } from "@/components/advancement/card";
import type { TeamFrom } from "@/lib/pitches/rules";

import { PitchText } from "./pitch-text";

/** The pitch or the choice that a team was put together for, for the fellows on it. The words are open until staff gave the team a project. */
export function TeamFromCard({ id, of, from: { title, by, about, pitch }, started }: { id: string; /** " of Night Owls", when there's more than one team. */ of: string; from: TeamFrom; /** The team has a project of its own by now. */ started: boolean }) {
  return (
    <AdvancementCard id={`from-${id}`} title={`What you're building${of}`} who={pitch ? "The fellows of the section that whoever pitched it is in, and your track's TAs, instructors and staff" : undefined}>
      <div className="min-w-0">
        <p className="wrap-anywhere font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{by ? `Pitched by ${by}` : "From your section's list"}</p>
      </div>
      {about && <p className="whitespace-pre-line wrap-anywhere">{about}</p>}
      {pitch && (
        <More text="Read the pitch" of={title} open={!started}>
          <div className="text-sm">
            <PitchText {...pitch} />
          </div>
        </More>
      )}
    </AdvancementCard>
  );
}
