import { EmptyState } from "@/components/ctp/empty-state";
import { PageHeader } from "@/components/ctp/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PartnerTeam } from "@/lib/teams/service";

/** The teams an EPL partner is linked to. It has only what teamsOfPartner() lets out. */
export function PartnerTeamsView({ teams }: { teams: PartnerTeam[] }) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Your teams" description="The teams CTP linked you to: what they build, and who's on them now." />
      {teams.length === 0 ? (
        <EmptyState title="No teams yet" body="CTP hasn't linked you to a team of a cohort that's going on." />
      ) : (
        <ul aria-label="Your teams" className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {teams.map(({ name, cohort, project, projectUrl, members }) => (
            <li key={`${cohort} ${name}`} className="grid min-w-0">
              <Card>
                <CardHeader>
                  <CardTitle><h2 className="break-words">{name}</h2></CardTitle>
                  <CardDescription>{cohort}</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-2 text-sm">
                  <p className="break-words">{project || "No project yet"}{projectUrl && <> <a href={projectUrl} target="_blank" rel="noreferrer" className="text-link underline underline-offset-4">Open it<span className="sr-only"> in a new tab</span></a></>}</p>
                  <p className="break-words">{members.length === 0 ? "Nobody is on it yet." : `${new Intl.ListFormat("en").format(members)}.`}</p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
