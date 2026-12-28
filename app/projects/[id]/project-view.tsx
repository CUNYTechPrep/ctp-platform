import { PageHeader } from "@/components/ctp/page-header";
import { PeopleList } from "@/components/ctp/people-list";
import { ProjectLinks } from "@/components/ctp/project-links";
import type { PublicProject } from "@/lib/teams/service";

/** The public page of a project. It has only what publicProject() lets out, and never says that someone isn't shown. */
export function ProjectView({ name, project, projectUrl, repoUrl, people }: PublicProject) {
  return (
    <div className="grid gap-8">
      <PageHeader title={name} description={project || undefined} />
      <ProjectLinks team={name} projectUrl={projectUrl} repoUrl={repoUrl} />
      {people.length > 0 && (
        <section aria-labelledby="people" className="grid gap-3">
          <h2 id="people" className="font-heading text-xl font-semibold">People</h2>
          <PeopleList label="People" people={people} />
        </section>
      )}
    </div>
  );
}
