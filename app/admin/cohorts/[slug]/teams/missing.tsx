import type { TeamsPage } from "@/lib/teams/service";

const list = (teams: { id: string; name: string }[]) =>
  teams.map(({ id, name }, index) => (
    <span key={id}>
      {index > 0 && ", "}
      <a href={`#team-${id}`} className="text-link underline underline-offset-4">{name}</a>
    </span>
  ));

/** The teams that still need a project or a repo, for whoever may change them. Not in a semester that isn't on, because nobody works on those. */
export function MissingParts({ page: { teams, mine, term, running } }: { page: TeamsPage }) {
  if (term !== running) return null;
  const theirs = teams.filter(({ track, noProject, members }) => mine.includes(track) && !noProject && members.length > 0);
  const noProject = theirs.filter(({ project }) => project === "");
  // A partner can keep the code in a place of their own.
  const noRepo = theirs.filter(({ repoUrl, partners }) => repoUrl === null && partners.length === 0);
  if (noProject.length + noRepo.length === 0) return null;
  return (
    <section aria-label="Teams that need something" className="grid gap-1 rounded-lg border border-border bg-card p-4 text-sm">
      {noProject.length > 0 && <p className="wrap-anywhere"><span className="font-medium">No project yet:</span> {list(noProject)}</p>}
      {noRepo.length > 0 && <p className="wrap-anywhere"><span className="font-medium">No repo yet:</span> {list(noRepo)}</p>}
      <p className="text-muted-foreground">Press Edit on a team to add it. The first time, a drafted team&apos;s form starts with what its choice says.</p>
    </section>
  );
}
