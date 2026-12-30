import Link from "next/link";

import { KeyUse } from "@/components/ctp/key-limits";
import { PeopleList } from "@/components/ctp/people-list";
import { ProjectLinks } from "@/components/ctp/project-links";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MAY_READ, OWNER_IN_WORDS } from "@/lib/ai/backends";
import { ENVIRONMENT_LABELS } from "@/lib/ai/key-owner";
import type { OwnTeam, OwnTeamKey } from "@/lib/teams/service";
import { hasProject, PARTNER_SEES, projectPage, PUBLIC_SEES } from "@/lib/teams/teams";

/** What the project's keys used, for everyone on the team. The key itself isn't here: whoever made it saw it once. */
function TeamKeys({ team, keys }: { team: string; keys: OwnTeamKey[] }) {
  return (
    <div className="grid gap-3 border-t border-border pt-3">
      <h4 className="font-medium">Your project&apos;s router keys</h4>
      {keys.map(({ environment, name: called, shares, stopped, lastDay, parts, owner, brought }, index) => {
        const label = ENVIRONMENT_LABELS[environment];
        // While staff swap an old key for a new one, there can be two for one environment.
        const same = keys.filter((key) => key.environment === environment);
        const name = called ? `${label}, ${called}` : same.length > 1 ? `${label} ${same.indexOf(keys[index]!) + 1}` : label;
        return (
          <div key={index} className="grid min-w-0 gap-2">
            <p>
              <span className="font-medium">{name}</span>
              {stopped ? ` ${stopped}` : lastDay && (lastDay === "No last day" ? "" : <span className="text-muted-foreground">, works until {lastDay}</span>)}
            </p>
            {brought ? <p className="text-muted-foreground">It has limits of its own, in tokens a month.</p> : shares ? <p className="text-muted-foreground">It shares the limits above.</p> : parts ? <KeyUse parts={parts} whose={`the ${called ? name : name.toLowerCase()} key of ${team}`} left /> : <p className="text-muted-foreground">What it used isn&apos;t available right now.</p>}
            {owner && (
              <p>
                {OWNER_IN_WORDS[owner]} owns the model backend this key uses. {owner === "PARTNER" && "Until the cohort is over, they can see your team's name and since when you use it. They see how much everyone on the account uses together, too. "}
                This platform doesn&apos;t show them what your project sends, {MAY_READ}{" "}
                <Link href="/docs/token-use#when-someone-else-owns-the-backend" className="text-link underline underline-offset-4">More about it</Link>
              </p>
            )}
          </div>
        );
      })}
      <p className="text-muted-foreground">Everyone on the team sees this. If a key gets close to a limit, tell your TA or instructor. <Link href="/me/keys" className="text-link underline underline-offset-4">Make a key or turn one off</Link></p>
    </div>
  );
}

/** The teams of whoever looks, with who else is on them. Staff change them. */
export function OwnTeams({ teams }: { teams: OwnTeam[] }) {
  return (
    <section aria-labelledby="teams" className="grid gap-3">
      <h2 id="teams" className="scroll-mt-20 font-heading text-xl font-semibold">{teams.length === 1 ? "Your team" : "Your teams"}</h2>
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {teams.map(({ id, name, cohort, section, project, projectUrl, repoUrl, others, partners, keys }) => (
          <Card key={id}>
            <CardHeader>
              <CardTitle><h3>{name}</h3></CardTitle>
              <CardDescription>{[cohort, section].filter(Boolean).join(", ")}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              {project && <p className="break-words">{project}</p>}
              <ProjectLinks team={name} projectUrl={projectUrl} repoUrl={repoUrl} />
              {hasProject({ project, projectUrl, repoUrl }) && <p><Link href={projectPage(id)} className="text-link underline underline-offset-4">Public page<span className="sr-only"> of {name}</span></Link>: anyone with its link sees {PUBLIC_SEES}.</p>}
              {others.length === 0 ? <p>Nobody else is on it yet.</p> : <PeopleList label={`Also on ${name}`} people={others} />}
              {partners.length > 0 && <p>EPL {partners.length === 1 ? "partner" : "partners"}: {new Intl.ListFormat("en").format(partners)}. They see {PARTNER_SEES}.</p>}
              {keys.length > 0 && <TeamKeys team={name} keys={keys} />}
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
