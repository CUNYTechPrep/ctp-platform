import type { TeamsPage } from "@/lib/teams/service";
import { Badge } from "@/components/ui/badge";
import { KIND_ABOUT, KIND_NAMES, LINK_KINDS } from "@/lib/teams/shared";

import { SharedProjectDialog } from "./shared-project-dialog";
import { StopSharing } from "./stop-sharing";

/** The teams that are connected, for one app or to help each other. Whoever is staff of the track of each team changes them. */
export function SharedProjects({ page }: { page: TeamsPage }) {
  const { shared, teams, connects } = page;
  const mayConnect = teams.filter(({ track, noProject }) => !noProject && connects.includes(track)).length > 1;
  if (shared.length === 0 && !mayConnect) return null;
  return (
    <section aria-labelledby="shared-projects" className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="shared-projects" className="font-heading text-xl font-semibold">Connected teams</h2>
          <ul className="max-w-prose text-sm text-muted-foreground">{LINK_KINDS.map((kind) => <li key={kind}><strong className="font-medium text-foreground">{KIND_NAMES[kind]}:</strong> {KIND_ABOUT[kind]}</li>)}</ul>
        </div>
        {mayConnect && <SharedProjectDialog page={page} project={null} />}
      </div>
      {shared.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {shared.map((project) => (
            <li key={project.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div className="grid min-w-0 gap-1">
                <div className="flex flex-wrap items-center gap-2"><h3 className="min-w-0 font-medium break-words">{project.name}</h3><Badge variant="outline">{KIND_NAMES[project.kind]}</Badge></div>
                <p className="text-sm break-words text-muted-foreground">{project.about}</p>
                <p className="text-sm break-words">{project.teams.length === 0 ? "No teams. Nothing is shared." : project.teams.map(({ name }) => name).join(", ")}</p>
                {project.off && <p className="text-sm">Nothing is shared now, because these teams don&apos;t have the same EPL partners anymore.</p>}
              </div>
              {project.mine && (
                <div className="flex flex-wrap gap-2">
                  <SharedProjectDialog page={page} project={project} />
                  {project.teams.length > 0 && <StopSharing page={page} project={project} />}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
