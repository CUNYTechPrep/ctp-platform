import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { KudosGiven } from "@/components/advancement/evidence";
import { KudosList } from "@/components/advancement/kudos-list";
import { RoleLine } from "@/components/advancement/role-line";
import { RoleResults } from "@/components/team-plan/role-results";
import { roleStops, type BadgeToSee } from "@/lib/badges/badges";
import type { OwnKudos } from "@/lib/badges/own";

import { BadgeSwitches } from "../../badge-switches";
import { AdvancementFrame, type AdvancementFrameProps } from "../advancement-frame";

const link = "text-link underline underline-offset-4";

/** What they earned with a role, what other fellows wrote about them, and which badges their profile shows. */
export function BadgesView({ frame, badges, onTeam, own: { top, roles, picksRoles, kudos, gave } }: { frame: AdvancementFrameProps; /** All of theirs, also the ones others don't see. */ badges: BadgeToSee[]; /** They're on a team now, so they have its page. */ onTeam: boolean; own: OwnKudos }) {
  // Someone can have a role badge from before, or from another track.
  const hasRoles = picksRoles || roles.length > 0 || badges.some(({ kind }) => kind !== "LEVEL");
  return (
    <AdvancementFrame {...frame} top={top}>
      {hasRoles && (
        <AdvancementCard id="role-badges" title="Role badges" end={<Link href="/docs/your-team#role-badges" className={link}>What each asks for</Link>} main wide>
          <p>One for each role on a team, in any order.</p>
          <RoleLine stops={roleStops(badges, roles)} />
          {onTeam && (
            <p>
              The badges for homework and milestones belong to your whole team, so they&apos;re on <Link href="/me/team" className={link}>your team&apos;s page</Link>.
            </p>
          )}
        </AdvancementCard>
      )}
      {roles.length > 0 && (
        <AdvancementCard id="roles-by-sprint" title="Your roles, by sprint">
          <RoleResults results={roles} />
        </AdvancementCard>
      )}
      {(top.section || kudos.length > 0) && (
        <AdvancementCard id="kudos" title="Kudos for helping" who="Whoever wrote it sees it too">
          <KudosList kudos={kudos} />
          <KudosGiven gave={gave} />
        </AdvancementCard>
      )}
      <AdvancementCard id="on-your-profile" title="Badges on your profile" who="Everyone who can see your profile sees the ones you turn on. CTP staff always see all of them">
        <BadgeSwitches badges={badges} />
      </AdvancementCard>
    </AdvancementFrame>
  );
}
