import { WhoSees } from "@/components/advancement/card";
import type { BadgeToSee } from "@/lib/badges/badges";

import { BadgeSwitches } from "../badge-switches";

/** All of their badges, also the ones others don't see. */
export const OwnBadges = ({ badges }: { badges: BadgeToSee[] }) => (
  <div className="grid gap-1 border-t border-border pt-4">
    <WhoSees>Everyone who can see your profile sees the badges you turn on. CTP staff always see all of them.</WhoSees>
    <BadgeSwitches badges={badges} />
  </div>
);
