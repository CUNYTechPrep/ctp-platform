/** Where a team's project is, and where its code is. Each says what it opens. */
export function ProjectLinks({ team, projectUrl, repoUrl }: { team: string; projectUrl: string | null; repoUrl: string | null }) {
  const links = [
    { href: projectUrl, text: "Open the project" },
    { href: repoUrl, text: "See the code on GitHub" },
  ].filter((link): link is { href: string; text: string } => link.href !== null);
  if (links.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {links.map(({ href, text }) => (
        <li key={text}>
          <a href={href} target="_blank" rel="noreferrer" className="text-link underline underline-offset-4">{text}<span className="sr-only"> of {team}, in a new tab</span></a>
        </li>
      ))}
    </ul>
  );
}
