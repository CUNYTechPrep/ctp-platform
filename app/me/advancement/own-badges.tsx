import { More, WhoSees } from "@/components/advancement/card";
import type { BadgeToSee } from "@/lib/badges/badges";

import { BadgeSwitches } from "../badge-switches";

/** All of their badges, also the ones others don't see. The line says what their profile shows now. */
export function OwnBadges({ badges }: { badges: BadgeToSee[] }) {
  const shown = badges.filter((badge) => badge.shown).map(({ label }) => label);
  return (
    <div className="border-t border-border pt-4">
      <More text={`Badges on your profile: ${shown.length === 0 ? "none shown" : new Intl.ListFormat("en").format(shown)}`}>
        <div className="grid gap-1">
          <WhoSees>Everyone who can see your profile sees the badges you turn on. CTP staff always see all of them.</WhoSees>
          <BadgeSwitches badges={badges} />
        </div>
      </More>
    </div>
  );
}
