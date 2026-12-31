
import type { ReactNode } from "react";

import { TeamDialog } from "@/app/admin/cohorts/[slug]/teams/team-dialog";
import { TeamsByTrack } from "@/app/admin/cohorts/[slug]/teams/teams-by-track";
import { PageHeader } from "@/components/ctp/page-header";
import { TERM_LABELS } from "@/lib/semesters";
import type { TeamsPage } from "@/lib/teams/service";

/** The teams an instructor changes. Nearly everyone teaches in one cohort. */
export function TaughtTeamsView({ pages, tabs }: { pages: TeamsPage[]; /** The row of pages about teams. */ tabs?: ReactNode }) {
  return (
    <div>
      <PageHeader
        title="Teams"
        description="Who builds which project together, in what you teach now. Fellows see their own team on their dashboard."
      />
      {tabs}
      <div className="flex flex-col gap-8">
        {pages.map((page) => (
          <section key={page.cohort.id} aria-labelledby={`cohort-${page.cohort.id}`} className="grid min-w-0 gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id={`cohort-${page.cohort.id}`} className="font-heading text-2xl font-semibold">
                {page.cohort.name}, {TERM_LABELS[page.term].toLowerCase()}
              </h2>
              <TeamDialog page={page} team={null} />
            </div>
            {page.teams.length === 0 ? <p className="text-muted-foreground">There are no teams yet.</p> : <TeamsByTrack page={page} />}
          </section>
        ))}
      </div>
    </div>
  );
}
