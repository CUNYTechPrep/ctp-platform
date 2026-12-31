import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { CheckList } from "@/components/team-plan/check-list";
import { RoleHelp } from "@/components/team-plan/role-helper";
import { ROLE_BADGES, roleBadgeLabel } from "@/lib/badges/badges";
import { weeksInWords } from "@/lib/team-badges/board";
import type { RolePage } from "@/lib/team-badges/role-badges";
import { GOOD_WEEK, ROLE_GOALS, type RoleProgress } from "@/lib/team-badges/role-checks";

import { DashboardFrame, type DashboardFrameProps } from "../../../dashboard-frame";
import { Choice } from "../../../teams/choice";

function Progress({ progress: { checks, good, link } }: { progress: RoleProgress }) {
  return (
    <>
      <p className="font-medium">{GOOD_WEEK[good]}</p>
      <CheckList label="Your weeks" checks={checks} />
      <AppLink href={link.href} className="w-fit text-link underline underline-offset-4">{link.text}</AppLink>
    </>
  );
}

const WENT: Record<RolePage["teams"][number]["before"][number]["is"], string> = { met: "requirements met", waiting: "one more class counts", "not met": "not met", "not counted": "not counted", "on now": "on now" };

function pickedInWords({ sprint: { sprint, weeks, is }, holder, yours }: RolePage["teams"][number], has: boolean): string {
  const when = `Sprint ${sprint}, ${weeksInWords(weeks)}`;
  if (!yours) return holder ? `Your team picked ${holder} for ${when}.` : `Nobody has this role for ${when} yet.`;
  if (is === "ahead") return `Your team picked you for ${when}. It starts after your Week ${weeks[0]! - 1} class.`;
  if (is === "over") return has ? `You had this role in ${when}, and you have the badge.` : `You had this role in ${when}.`;
  return `Your team picked you for ${when}. ${has ? "You have the badge already, and it stays yours." : "One good week in it is what the badge asks for."}`;
}

/** One role: what its badge takes, how that's going for the one who has it, and what helps with the role for the whole team. */
export function RoleBadgeView({ frame, page: { role, name, has, teams } }: { frame: DashboardFrameProps; page: RolePage }) {
  const { about, goals } = ROLE_GOALS[role];
  return (
    <DashboardFrame
      {...frame}
      title={name}
      description={about}
      back={{ href: "/me/team", text: "Your team" }}
      who="Your team sees who has the role, and what helps with it. Your team doesn't see how your badge is going. Your instructors and the staff of your track see it once the sprint is over."
    >
      <Choice label="Role badges" of={ROLE_BADGES.map((one) => ({ href: `/me/team/roles/${one.toLowerCase()}`, text: roleBadgeLabel(one), here: one === role }))} />
      <div className="flex flex-wrap items-center gap-5">
        <img src={`/badges/${role.toLowerCase()}.webp`} alt={`${name} badge`} width={512} height={512} className="size-28 shrink-0 rounded-full" />
        <p className="max-w-prose min-w-0 flex-1 basis-60">{has ? <>You have this badge. <Link href="/me/advancement/badges#on-your-profile" className="text-link underline underline-offset-4">Choose whether others see it</Link>.</> : "What it asks for is counted from GitHub. Once you met it, your instructors and the CTP staff of your track give the badge."}</p>
      </div>
      {teams.map((team) => (
        <div key={team.id} className="grid gap-8">
        <AdvancementCard id={`role-${team.id}`} title={team.name}>
          <p>{pickedInWords(team, has)}</p>
          {team.not && <p className="rounded-lg bg-muted p-4">{team.not}</p>}
          {team.progress ? <Progress progress={team.progress} /> : (
            <div className="grid gap-2">
              <h3 className="font-heading text-lg font-semibold">How you earn it</h3>
              <p>With one good week in the sprint. In a good week:</p>
              <ul className="list-disc pl-5">{goals.map((goal) => <li key={goal}>{goal}</li>)}</ul>
            </div>
          )}
          {team.before.length > 0 && <p className="text-muted-foreground">You had it before: {team.before.map(({ sprint, is, given }) => `Sprint ${sprint}, ${given ? "badge given" : WENT[is]}`).join("; ")}. <Link href="/me/advancement/badges#roles-by-sprint" className="text-link underline underline-offset-4">See how it went</Link></p>}
        </AdvancementCard>
        {team.helper && (
          <AdvancementCard id={`helper-${team.id}`} title={`For whoever is on ${name}${teams.length > 1 ? `, ${team.name}` : ""}`} who="Everyone on the team">
            <RoleHelp helper={team.helper} />
          </AdvancementCard>
        )}
        </div>
      ))}
    </DashboardFrame>
  );
}
