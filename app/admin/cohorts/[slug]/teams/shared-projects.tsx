import type { TeamsPage } from "@/lib/teams/service";
import { SHARED_SEES } from "@/lib/teams/shared";

import { SharedProjectDialog } from "./shared-project-dialog";
import { StopSharing } from "./stop-sharing";

/** The teams that are connected, for one project or to review each other's. Whoever is staff of the track of each team changes them. */
export function SharedProjects({ page }: { page: TeamsPage }) {
  const { shared, teams, connects } = page;
  const mayConnect = teams.filter(({ track, noProject }) => !noProject && connects.includes(track)).length > 1;
  if (shared.length === 0 && !mayConnect) return null;
  return (
    <section aria-labelledby="shared-projects" className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="shared-projects" className="font-heading text-xl font-semibold">Connected teams</h2>
          <p className="max-w-prose text-sm text-muted-foreground">Teams that build one project together, or that review each other&apos;s projects. They see {SHARED_SEES}.</p>
        </div>
        {mayConnect && <SharedProjectDialog page={page} project={null} />}
      </div>
      {shared.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {shared.map((project) => (
            <li key={project.id} className="flex flex-wrap items-start justify-between gap-3 p-4">
              <div className="grid min-w-0 gap-1">
                <h3 className="font-medium break-words">{project.name}</h3>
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
