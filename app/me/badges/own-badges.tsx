import type { BadgeToSee } from "@/lib/badges/badges";

import { BadgeSwitches } from "../badge-switches";

/** All of their badges, also the ones others don't see. */
export const OwnBadges = ({ badges }: { badges: BadgeToSee[] }) => (
  <section aria-labelledby="badges" className="grid max-w-3xl gap-3">
    <div>
      <h2 id="badges" className="scroll-mt-20 font-heading text-xl font-semibold">
        Badges
      </h2>
      <p className="text-sm text-muted-foreground">Turn on the ones your profile shows. Everyone who can see your profile sees them then. This saves right away.</p>
    </div>
    <BadgeSwitches badges={badges} />
  </section>
);
