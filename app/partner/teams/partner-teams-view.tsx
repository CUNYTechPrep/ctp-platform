import { EmptyState } from "@/components/ctp/empty-state";
import { PeopleList } from "@/components/ctp/people-list";
import { ProjectLinks } from "@/components/ctp/project-links";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PartnerTeam } from "@/lib/teams/service";

import { PartnerMenu, TEAMS } from "../partner-frame";

/** The teams an EPL partner is linked to. It has only what teamsOfPartner() lets out. */
export function PartnerTeamsView({ teams }: { teams: PartnerTeam[] }) {
  return (
    <PartnerMenu current={TEAMS} title="Your teams" description="The teams CTP linked you to: what they build, and who's on them now.">
      {teams.length === 0 ? (
        <EmptyState title="No teams yet" body="CTP hasn't linked you to a team of a cohort that's going on." />
      ) : (
        <ul aria-label="Your teams" className="grid gap-6 md:grid-cols-2">
          {teams.map(({ name, cohort, project, projectUrl, repoUrl, members }) => (
            <li key={`${cohort} ${name}`} className="grid min-w-0">
              <Card>
                <CardHeader>
                  <CardTitle><h2 className="break-words">{name}</h2></CardTitle>
                  <CardDescription>{cohort}</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-2 text-sm">
                  <p className="break-words">{project || "No project yet"}</p>
                  <ProjectLinks team={name} projectUrl={projectUrl} repoUrl={repoUrl} />
                  {members.length === 0 ? <p>Nobody is on it yet.</p> : <PeopleList label={`On ${name}`} people={members} />}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </PartnerMenu>
  );
}
