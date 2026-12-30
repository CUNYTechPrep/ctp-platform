import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { EmptyState } from "@/components/ctp/empty-state";
import { StandupToRead } from "@/components/standup/standup-to-read";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { BoardPlace } from "@/lib/team-badges/access";
import type { TeamWork, WorkRow, WorkTeam } from "@/lib/team-badges/work";

import { DashboardFrame, type DashboardFrameProps } from "../../dashboard-frame";
import { Choice } from "../choice";

const PATH = "/me/teams/work";
const address = (place: BoardPlace, section: string | null, week: number | null) => `${PATH}?${new URLSearchParams({ board: place.id, ...(section && { section }), ...(week !== null && { week: String(week) }) })}`;

function planInWords(week: number, { plan, noProject, hasRepo }: WorkTeam): string {
  if (noProject) return "This team has no project, so there's only homework here.";
  if (!plan) return `${hasRepo ? "Its repo doesn't have CTP's GitHub app" : "It doesn't have a repo on the platform yet"}, so there's only homework here.`;
  if (plan.all === 0) return `Week ${week}: nothing planned.`;
  return plan.finished ? `Week ${week}: complete, ${plan.all} ${plan.all === 1 ? "feature" : "features"}.` : `Week ${week}: ${plan.done} of ${plan.all} ${plan.all === 1 ? "feature" : "features"} done.`;
}

function Person({ row: { name, roles, work, homework }, gitHub, showHomework }: { row: WorkRow; gitHub: boolean; showHomework: boolean }) {
  return (
    <TableRow>
      <TableHead scope="row" className="h-auto min-w-36 py-3 align-top whitespace-normal text-foreground">
        {name}
        {roles.length > 0 && <span className="mt-1 flex flex-wrap gap-1">{roles.map((role) => <Badge key={role} variant="secondary">{role}</Badge>)}</span>}
      </TableHead>
      {gitHub &&
        (work ? (
          <>
            <TableCell className="py-3 text-right align-top tabular-nums">{work.closed.length > 0 ? work.closed.length : "Nothing yet"}</TableCell>
            <TableCell className="py-3 text-right align-top tabular-nums">{work.closedInSprint}</TableCell>
            <TableCell className="min-w-48 py-3 align-top whitespace-normal break-words">{work.open.length > 0 ? work.open.join(", ") : "No open issue"}</TableCell>
            <TableCell className="py-3 text-right align-top tabular-nums">{work.reviewedInSprint}</TableCell>
          </>
        ) : (
          <TableCell colSpan={4} className="py-3 align-top whitespace-normal text-muted-foreground">No GitHub account on the platform</TableCell>
        ))}
      {showHomework && <TableCell className="py-3 align-top">{homework === null ? "None" : homework ? "Complete" : "Not yet"}</TableCell>}
    </TableRow>
  );
}

/** Each team of a section: what it planned for the week, and who's doing it. From A to Z, without a ranking. */
export function WorkView({ frame, places, work: { place, sections, section, weeks, week, homework, teams } }: { frame: DashboardFrameProps; places: BoardPlace[]; work: TeamWork }) {
  return (
    <DashboardFrame
      {...frame}
      title="Who's doing what"
      description={`The teams of ${place.name}. An issue counts for whoever it's assigned to on GitHub.`}
      back={{ href: `/me/teams?board=${encodeURIComponent(place.id)}`, text: "Every team's badges" }}
      actions={<><Button asChild variant="outline"><Link href={`/teaching/team-notes${section ? `?section=${encodeURIComponent(section)}` : ""}`}>Team notes</Link></Button><Button asChild variant="outline"><Link href={`/me/teams/timeline?${new URLSearchParams({ board: place.id, ...(section && sections.length > 1 && { section }) })}`}>Timeline</Link></Button></>}
      who="Only the TAs, instructors and staff of this track can open this page. Fellows see this for their own team."
    >
      {places.length > 1 && <Choice label="Cohort and track" of={places.map((one) => ({ href: address(one, null, null), text: one.name, here: one.id === place.id }))} />}
      {sections.length > 1 && <Choice label="Section" of={sections.map(({ id, name }) => ({ href: address(place, id, week), text: name, here: id === section }))} />}
      {weeks.length > 1 && <Choice label="Week" of={weeks.map((one, at) => ({ href: address(place, section, one), text: at === 0 ? `Week ${one}, now` : `Week ${one}`, here: one === week }))} />}
      {teams.length === 0 || week === null ? (
        <EmptyState title="No teams yet" body="They're here once this section has teams and classes." />
      ) : (
        teams.map((team) => (
          <AdvancementCard key={team.id} id={`team-${team.id}`} title={team.name} wide>
            <div>
              {team.project && <p className="break-words text-muted-foreground">{team.project}</p>}
              <p className="font-medium">{planInWords(week, team)}</p>
              {team.noProject ? null : team.plansHere ? (
                <p>
                  <Link href={`${PATH}/${team.id}`} className="text-link underline underline-offset-4">The plan of {team.name}</Link>, by milestone and by week.
                </p>
              ) : <p>It doesn&apos;t plan on the platform.</p>}
            </div>
            {team.people.length === 0 ? (
              <p className="text-muted-foreground">Nobody is on this team now.</p>
            ) : (team.plan || homework !== null) && (
              <Table aria-label={`Who's doing what on ${team.name}`}>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Fellow</TableHead>
                    {team.plan && (
                      <>
                        <TableHead scope="col" className="text-right">Closed this week</TableHead>
                        <TableHead scope="col" className="text-right">Closed this sprint</TableHead>
                        <TableHead scope="col">On now</TableHead>
                        <TableHead scope="col" className="text-right">PRs reviewed</TableHead>
                      </>
                    )}
                    {homework !== null && <TableHead scope="col">Week {homework} homework</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {team.people.map((row, index) => <Person key={index} row={row} gitHub={team.plan !== null} showHomework={homework !== null} />)}
                </TableBody>
              </Table>
            )}
            {team.standup !== null && team.people.length > 0 && (
              <section aria-label={`Standup of ${team.name}`} className="grid gap-1">
                <h3 className="font-heading text-lg font-semibold">Standup, Week {team.standup}</h3>
                <ul className="divide-y divide-border">
                  {team.people.map(({ name, standup }, index) => (
                    <li key={index} className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr] sm:gap-4">
                      <p className="font-medium break-words">{name}</p>
                      <StandupToRead standup={standup} name={name} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </AdvancementCard>
        ))
      )}
    </DashboardFrame>
  );
}
