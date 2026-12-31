import { AdvancementCard } from "@/components/advancement/card";
import { NewestClaims } from "@/components/advancement/newest-claims";
import type { OwnEvidence } from "@/lib/badges/own";

import { AdvancementFrame, type AdvancementFrameProps } from "../advancement-frame";

/** What they said in their weekly entries, by part, and what was said about it. */
export function EvidenceView({ frame, own: { top, semesters } }: { frame: AdvancementFrameProps; own: OwnEvidence }) {
  return (
    <AdvancementFrame {...frame} top={top}>
      <AdvancementCard id="self-advocacy" title="Your newest claim for each part" who="Staff see it once it's turned in" main wide>
        <NewestClaims semesters={semesters} />
      </AdvancementCard>
    </AdvancementFrame>
  );
}
