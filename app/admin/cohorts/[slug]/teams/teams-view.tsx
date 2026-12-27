import Link from "next/link";

import { PageHeader } from "@/components/ctp/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TRACK_LABELS, TRACKS } from "@/lib/permissions";
import { TERM_LABELS, TERM_SLUGS } from "@/lib/semesters";
import type { TeamRow, TeamsPage } from "@/lib/teams/service";
import { USUAL_SIZE } from "@/lib/teams/teams";

import { SemesterSwitch } from "../semester-switch";
import { AddToTeam, TakeOffTeam } from "./change-team";
import { TeamDialog } from "./team-dialog";

const DAY = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" });
const LABELS = { dropped: "Dropped", alum: "Alumni" };

/** The teams of one cohort, by track. Whoever looks after a track changes its teams. */
export function TeamsView({ page }: { page: TeamsPage }) {
  const { cohort, term, running, teams, mine } = page;
  return (
    <div className="flex flex-col gap-10">
      <PageHeader
        title={`Teams of ${cohort.name}`}
        description="Who builds which project together. The staff of a track change its teams, and fellows see their own on their dashboard."
        actions={
          <>
            {mine.length > 0 && <TeamDialog page={page} team={null} />}
            <Button asChild variant="outline">
              <Link href={`/admin/cohorts/${cohort.slug}?semester=${TERM_SLUGS[term]}`}>Back to {cohort.name}</Link>
            </Button>
          </>
        }
      />
      <SemesterSwitch path={`/admin/cohorts/${cohort.slug}/teams`} term={term} running={running} />
      {teams.length === 0 && <p className="text-muted-foreground">There are no teams in {TERM_LABELS[term].toLowerCase()} yet.</p>}
      {TRACKS.filter((track) => teams.some((team) => team.track === track)).map((track) => (
        <section key={track} aria-labelledby={`track-${track}`} className="grid min-w-0 gap-4">
          <h2 id={`track-${track}`} className="font-heading text-xl font-semibold">{TRACK_LABELS[track]}</h2>
          <div className="grid items-start gap-6 lg:grid-cols-2">
            {teams.filter((team) => team.track === track).map((team) => <Team key={team.id} page={page} team={team} />)}
          </div>
        </section>
      ))}
    </div>
  );
}

function Team({ page, team }: { page: TeamsPage; team: TeamRow }) {
  const { id, name, track, section, project, projectUrl, members, partners, before, keys } = team;
  const mine = page.mine.includes(track);
  const free = (page.people[track] ?? []).filter((person) => !members.some((member) => member.id === person.id));
  return (
    <article aria-labelledby={`team-${id}`} className="grid min-w-0 gap-4 rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={`team-${id}`} className="font-heading text-lg font-semibold break-words">{name}</h3>
          <p className="text-sm break-words text-muted-foreground">{[section?.name ?? "No section", project || "No project yet"].join(". ")}</p>
          {projectUrl && <a href={projectUrl} target="_blank" rel="noreferrer" className="text-sm break-all text-link underline underline-offset-4">{projectUrl}<span className="sr-only"> (opens in a new tab)</span></a>}
          {partners.length > 0 && <p className="text-sm break-words">EPL {partners.length === 1 ? "partner" : "partners"}: {partners.map(({ name }) => name).join(", ")}</p>}
        </div>
        {mine && <TeamDialog page={page} team={team} />}
      </div>
      {members.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody is on it yet.</p>
      ) : (
        <ul aria-label={`People on ${name}`} className="divide-y divide-border rounded-lg border border-border">
          {members.map((person) => (
            <li key={person.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 font-medium">{person.name}{person.is && <Badge variant="outline">{LABELS[person.is]}</Badge>}</div>
                <p className="text-sm text-muted-foreground">Since {DAY.format(person.since)}</p>
              </div>
              {mine && <TakeOffTeam team={team} person={person} />}
            </li>
          ))}
        </ul>
      )}
      {members.length > USUAL_SIZE && <p className="text-sm">{members.length} people are on this team. Most have up to {USUAL_SIZE}.</p>}
      {mine && <AddToTeam team={team} people={free} />}
      {keys && keys.length > 0 && (
        <div className="grid gap-1 text-sm">
          <h4 id={`keys-${id}`} className="font-medium">Router keys</h4>
          <ul aria-labelledby={`keys-${id}`} className="grid gap-1 text-muted-foreground">
            {keys.map(({ routerId, person, left }) => (
              <li key={routerId}>Key {routerId}, in the name of {person}{left && ". They aren't on the team now, so put someone else's name on it"}</li>
            ))}
          </ul>
          <Link href="/admin/tokens/keys" className="w-fit text-link underline underline-offset-4">Change or stop them on Keys</Link>
        </div>
      )}
      {before.length > 0 && (
        <details className="text-sm">
          <summary className="w-fit cursor-pointer rounded-sm text-muted-foreground">Who was on it before ({before.length})</summary>
          <ul className="grid gap-1 pt-2">
            {before.map((stay) => <li key={stay.id}>{stay.name}, {DAY.format(stay.from)} to {DAY.format(stay.to)}</li>)}
          </ul>
        </details>
      )}
    </article>
  );
}
