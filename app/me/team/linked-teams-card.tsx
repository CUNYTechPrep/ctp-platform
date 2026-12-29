import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { Badge } from "@/components/ui/badge";
import type { TeamProgress } from "@/lib/team-badges/service";
import type { LinkedTeam } from "@/lib/teams/linked-work";

const LINK = "text-link underline underline-offset-4";
const NewTab = () => <span className="sr-only">, in a new tab</span>;

function OneTeam({ team: { name, project, repoUrl, is, pulls, open } }: { team: LinkedTeam }) {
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

/** The teams that staff connected theirs with, and what could use a review there. */
export function LinkedTeamsCard({ team: { id, linked }, of }: { team: TeamProgress; of: string }) {
  if (linked.length === 0) return null;
  return (
    <AdvancementCard id={`linked-${id}`} title={`Connected teams${of}`}>
      <p>
        Look at each other&apos;s work. A review of their pull request fits Collaboration in your weekly entry, like one in your own team.{" "}
        <Link href="/docs/your-team#teams-that-yours-is-connected-with" className={LINK}>What connected teams see</Link>
      </p>
      <ul className="divide-y divide-border">{linked.map((team) => <OneTeam key={team.id} team={team} />)}</ul>
    </AdvancementCard>
  );
}
