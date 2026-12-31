import Link from "next/link";

import { ProjectLinks } from "@/components/ctp/project-links";
import { Badge } from "@/components/ui/badge";
import { ENVIRONMENT_LABELS, TEAM_WITHOUT_PROJECT } from "@/lib/ai/key-owner";
import { modelsInWords } from "@/lib/ai/models";
import { TRACK_LABELS, TRACKS } from "@/lib/permissions";
import type { TeamRow, TeamsPage } from "@/lib/teams/service";
import { KIND_NAMES } from "@/lib/teams/shared";
import { hasProject, projectPage, USUAL_SIZE } from "@/lib/teams/teams";

import { AddToTeam, TakeOffTeam } from "./change-team";
import { MissingParts } from "./missing";
import { TeamModels } from "./team-models";
import { TeamDialog } from "./team-dialog";

const DAY = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" });
const LABELS = { dropped: "Dropped", alum: "Alumni" };

/** Every team on the page, under its track. */
export function TeamsByTrack({ page }: { page: TeamsPage }) {
  const { teams } = page;
  // Only whoever changes the teams of a track may read what its fellows picked.
  const sections = page.sections.filter(({ track }) => page.mine.includes(track));
  return (
    <>
        {sections.length > 0 && (
          <nav aria-label="What fellows picked" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <span className="text-muted-foreground">What everyone picked for a project:</span>
            {sections.map(({ id, name }) => <Link key={id} href={`/teaching/projects/picks/${id}`} className="font-medium text-link underline underline-offset-4">{name}</Link>)}
          </nav>
        )}
        <MissingParts page={page} />
        {TRACKS.filter((track) => teams.some((team) => team.track === track)).map((track) => (
          <section key={track} aria-labelledby={`track-${track}`} className="grid min-w-0 gap-4">
            <h2 id={`track-${track}`} className="font-heading text-xl font-semibold">{TRACK_LABELS[track]}</h2>
            <div className="grid items-start gap-6 lg:grid-cols-2">
              {teams.filter((team) => team.track === track).map((team) => <Team key={team.id} page={page} team={team} />)}
            </div>
          </section>
        ))}
    </>
  );
}

function Team({ page, team }: { page: TeamsPage; team: TeamRow }) {
  const { id, name, track, section, noProject, project, projectUrl, repoUrl, members, partners, before, keys, may } = team;
  const mine = page.mine.includes(track);
  const connected = page.shared.filter((project) => project.teams.some((one) => one.id === id));
  const free = (page.people[track] ?? []).filter((person) => !members.some((member) => member.id === person.id));
  return (
    <article aria-labelledby={`team-${id}`} className="grid min-w-0 gap-4 rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={`team-${id}`} className="scroll-mt-20 font-heading text-lg font-semibold break-words">{name}</h3>
          <p className="text-sm break-words text-muted-foreground">{[section?.name ?? "No section", noProject ? "No project, for interview prep" : project || "No project yet"].join(". ")}</p>
          <ProjectLinks team={name} projectUrl={projectUrl} repoUrl={repoUrl} />
          {hasProject(team) && <p className="text-sm"><Link href={projectPage(id)} className="text-link underline underline-offset-4">Public page<span className="sr-only"> of {name}</span></Link></p>}
          {connected.map((project) => <p key={project.id} className="text-sm break-words">{KIND_NAMES[project.kind]}: {project.name}</p>)}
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
      {!noProject && members.length > USUAL_SIZE && <p className="text-sm">{members.length} people are on this team. Most have up to {USUAL_SIZE}.</p>}
      {mine && <AddToTeam team={team} people={free} />}
      {may && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p>{noProject ? TEAM_WITHOUT_PROJECT : may.length > 0 ? `It can make a key for ${modelsInWords(may)}.` : "It can't make a key for any model."}</p>
          {/* A key it has from before can still lose a model. */}
          {(!noProject || (keys?.length ?? 0) > 0) && <TeamModels team={team} teams={page.teams.filter((one) => one.may && (!one.noProject || (one.keys?.length ?? 0) > 0))} />}
        </div>
      )}
      {keys && keys.length > 0 && (
        <div className="grid gap-1 text-sm">
          <h4 id={`keys-${id}`} className="font-medium">Router keys</h4>
          <ul aria-labelledby={`keys-${id}`} className="grid gap-1 text-muted-foreground">
            {keys.map(({ routerId, environment, stopped, partner }, index) => (
              <li key={routerId ?? index}>{ENVIRONMENT_LABELS[environment]}: {routerId ? `key ${routerId}` : `a key${stopped ? ` that ${stopped}` : ""}`}{partner && ". An EPL partner owns the model backend it uses"}</li>
            ))}
          </ul>
          {keys.some(({ routerId }) => routerId !== null) ? <Link href="/admin/tokens/keys" className="w-fit text-link underline underline-offset-4">See, change or stop them on Keys</Link> : <p className="text-muted-foreground">Only staff change a key.</p>}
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
