import { Badge } from "@/components/ui/badge";
import type { LinkedTeam } from "@/lib/teams/linked-work";

const LINK = "text-link underline underline-offset-4";
const NewTab = () => <span className="sr-only">, in a new tab</span>;

/** Another team, with what could use a review there. */
export function LinkedTeamPart({ team: { name, project, repoUrl, is, pulls, open } }: { team: LinkedTeam }) {
  return (
    <li className="grid gap-2 py-4 first:pt-0 last:pb-0">
      <div>
        <h3 className="font-medium break-words">{name}</h3>
        {project && <p className="break-words text-muted-foreground">{project}</p>}
      </div>
      {repoUrl && <a href={repoUrl} target="_blank" rel="noreferrer" className={`${LINK} w-fit text-sm`}>See the code on GitHub<span className="sr-only"> of {name}</span><NewTab /></a>}
      {is === "private" && <p className="text-sm">Their repo is private, so their pull requests aren&apos;t here.</p>}
      {is === "shown" && pulls.length === 0 && <p className="text-sm">No open pull requests right now.</p>}
      {pulls.length > 0 && (
        <ul aria-label={`Open pull requests of ${name}`} className="divide-y divide-border rounded-lg border border-border">
          {pulls.map(({ number, title, url, draft, reviewed }) => (
            <li key={number} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2">
              <a href={url} target="_blank" rel="noreferrer" className={`${LINK} min-w-0 break-words`}>{title}<NewTab /></a>
              <span className="flex flex-wrap gap-1.5">
                {draft && <Badge variant="outline">Draft</Badge>}
                <Badge variant={reviewed || draft ? "outline" : "secondary"}>{reviewed ? "Has a review" : "No review yet"}</Badge>
              </span>
            </li>
          ))}
        </ul>
      )}
      {open > pulls.length && repoUrl && <a href={`${repoUrl.replace(/\.git$/i, "")}/pulls`} target="_blank" rel="noreferrer" className={`${LINK} w-fit text-sm`}>{`See all ${open} on GitHub`}<span className="sr-only"> of {name}</span><NewTab /></a>}
    </li>
  );
}
