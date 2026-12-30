import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { weeksInWords } from "@/lib/team-badges/board";
import type { RoleSprint, TeamRoles } from "@/lib/team-badges/roles";

import { DashboardFrame, type DashboardFrameProps } from "../../dashboard-frame";
import { PickRole } from "./pick-role";

const IS: Record<RoleSprint["is"], string | null> = { over: "Over", now: "Now", ahead: null };

function Sprint({ team, sprint: { sprint, weeks, is, holders } }: { team: TeamRoles; sprint: RoleSprint }) {
  return (
    <li className="grid gap-4 py-5 first:pt-0 last:pb-0 lg:grid-cols-[10rem_1fr]">
      <div>
        <h3 className="flex items-center gap-2 font-heading text-lg font-semibold">
          Sprint {sprint}
          {IS[is] && <Badge variant={is === "now" ? "default" : "secondary"}>{IS[is]}</Badge>}
        </h3>
        <p className="text-sm text-muted-foreground">{weeksInWords(weeks)}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {team.roles.map((role) => {
          const holder = holders[role.id] ?? null;
          return is === "over" && holder ? (
            <div key={role.id} className="grid content-start gap-1.5">
              <p className="text-sm font-medium">{role.name}</p>
              <p className="break-words">{holder.name}</p>
            </div>
          ) : (
            <PickRole key={role.id} teamId={team.id} sprint={sprint} role={role} holder={holder} people={team.people} />
          );
        })}
      </div>
    </li>
  );
}

/** Who has which role, for every sprint of the semester on one page. For the people on the team. */
export function RolesView({ frame, teams }: { frame: DashboardFrameProps; teams: TeamRoles[] }) {
  return (
    <DashboardFrame
      {...frame}
      title="Team roles"
      description="Pick who has each role, for the whole semester. You can change it until the sprint's last class. After that you can only fill in an empty one, and that earns no badge."
      actions={
        <Button asChild variant="outline">
          <Link href="/me/team">Back to your team</Link>
        </Button>
      }
      who="The people on your team can open this page and pick. CTP staff can see each change in the audit log."
    >
      {teams.map((team) => (
        <AdvancementCard key={team.id} id={`roles-${team.id}`} title={team.name} who="Everyone on the team now">
          <p>
            What helps with each role, and what its badge takes:{" "}
            {team.roles.map(({ id, name }, at) => (
              <span key={id}>
                {at > 0 && ", "}
                <Link href={`/me/team/roles/${id.toLowerCase()}`} className="text-link underline underline-offset-4">{name}</Link>
              </span>
            ))}
            . The TPM also writes the <Link href="/me/team/plan?by=weeks" className="text-link underline underline-offset-4">standup notes</Link>.
          </p>
          <ul className="divide-y divide-border">
            {team.sprints.map((sprint) => (
              <Sprint key={sprint.sprint} team={team} sprint={sprint} />
            ))}
          </ul>
        </AdvancementCard>
      ))}
    </DashboardFrame>
  );
}
