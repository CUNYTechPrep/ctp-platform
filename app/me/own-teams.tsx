import Link from "next/link";

import { More } from "@/components/advancement/card";
import { KeyUse } from "@/components/ctp/key-limits";
import { PeopleList } from "@/components/ctp/people-list";
import { ProjectLinks } from "@/components/ctp/project-links";
import { MAY_READ, OWNER_IN_WORDS } from "@/lib/ai/backends";
import { ENVIRONMENT_LABELS } from "@/lib/ai/key-owner";
import { LIMIT_NAMES, limitAmount, warningOf, type KeyPart } from "@/lib/ai/limit-names";
import type { NextStep, OwnTeam, OwnTeamKey } from "@/lib/teams/service";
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
      <p className="text-muted-foreground">Everyone on the team sees this. If a key gets close to a limit, tell your TA or instructor. <Link href="/me/ai#own-keys" className="text-link underline underline-offset-4">Make a key or turn one off</Link></p>
    </div>
  );
}

/** A key of the project that someone should know about now: one that's close to a limit, or that stopped. */
function KeysToWatch({ keys }: { keys: OwnTeamKey[] }) {
  const working = keys.filter(({ stopped }) => !stopped);
  const close = working.flatMap((key, index) => {
    // While the team swaps a key, there can be two for one site.
    const same = working.filter(({ environment }) => environment === key.environment);
    const which = `${ENVIRONMENT_LABELS[key.environment].toLowerCase()} key${same.length > 1 ? ` ${key.name ?? same.indexOf(key) + 1}` : ""}`;
    // Keys that share their limits say it once.
    const said = (part: KeyPart) => key.shares && working.slice(0, index).some(({ parts }) => parts?.some((one) => one.name === part.name && one.used === part.used && one.limit === part.limit));
    return (key.parts ?? []).filter((part) => warningOf(part) && !said(part)).map((part) => ({ id: `${index} ${part.name}`, which, part }));
  });
  return (
    <>
      {close.map(({ id, which, part: { name, used, limit, unit } }) => (
        <p key={id} className="font-medium">
          {LIMIT_NAMES[name]}, {which}: {limitAmount(used, unit)} of {limitAmount(limit!, unit)} used
        </p>
      ))}
      {keys.map(({ environment, name, stopped }, index) => stopped && (
        <p key={index}>
          The {ENVIRONMENT_LABELS[environment].toLowerCase()} key{name && ` ${name}`} {stopped}.
        </p>
      ))}
    </>
  );
}

const NEXT: Record<NextStep, string> = {
  roles: "Next: pick your roles in class, and plan your first sprint together.",
  meet: "Next: meet your team in class, and agree on how you work together.",
  prep: "Next: the Interview Prep Tasks in your homework. On this team you have to do them.",
};

const TERM = / (Fall|Spring)$/;
/** "From the fall", when that's true for all of them. */
function pastTitle(teams: OwnTeam[]): string {
  const terms = new Set(teams.map(({ cohort }) => TERM.exec(cohort)?.[1]?.toLowerCase()));
  const [term] = terms;
  return terms.size === 1 && term ? `From the ${term}` : "Earlier teams";
}

/** The teams of whoever looks: the name and who else is on it, and the rest under a line that opens. Staff change them. */
export function OwnTeams({ teams, past = false, hasPage = false }: { teams: OwnTeam[]; /** From a semester before this one. */ past?: boolean; /** They have the page about their team now. */ hasPage?: boolean }) {
  const id = past ? "teams-before" : "teams";
  /** A page of that team. With more than one, the address says which. */
  const at = (path: string, team: string) => (teams.length > 1 ? `${path}?${new URLSearchParams({ team })}` : path);
  return (
    <section aria-labelledby={id} className="grid gap-3">
      <h2 id={id} className="scroll-mt-20 font-heading text-xl font-semibold">{past ? pastTitle(teams) : teams.length === 1 ? "Your team" : "Your teams"}</h2>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card text-card-foreground">
        {teams.map(({ id, name, cohort, section, project, projectUrl, repoUrl, others, partners, keys, plans, from, next }) => (
          <li key={id} className="grid gap-2 p-4 text-sm">
            <h3 className="text-base font-semibold break-words">{hasPage && !past ? <Link href={at("/me/team", id)} className="text-link underline underline-offset-4">{name}</Link> : name}</h3>
            <p className="text-muted-foreground">{[cohort, section].filter(Boolean).join(", ")}</p>
            {!past && <p className="break-words">{others.length === 0 ? "Nobody else is on it yet." : `With ${new Intl.ListFormat("en").format(others.map((person) => person.name))}`}</p>}
            {!past && !project && from && <p className="wrap-anywhere">You&apos;re building <span className="font-medium">{from.title}</span>{from.by && `, pitched by ${from.by}`}.</p>}
            {!past && next && <p>{NEXT[next]}</p>}
            {hasPage && !past && plans && <p className="flex flex-wrap gap-x-4 gap-y-1"><Link href={at("/me/sprint", id)} className="text-link underline underline-offset-4">This sprint<span className="sr-only"> of {name}</span></Link><Link href={at("/me/sprint/standup", id)} className="text-link underline underline-offset-4">Standup notes<span className="sr-only"> of {name}</span></Link></p>}
            {!past && <KeysToWatch keys={keys} />}
            <More text={`Project${keys.length > 0 ? ", people and keys" : " and people"}`} of={name}>
              <div className="grid gap-2">
                {project && <p className="break-words">{project}</p>}
                <ProjectLinks team={name} projectUrl={projectUrl} repoUrl={repoUrl} />
                {hasProject({ project, projectUrl, repoUrl }) && <p><Link href={projectPage(id)} className="text-link underline underline-offset-4">Public page<span className="sr-only"> of {name}</span></Link>: anyone with its link sees {PUBLIC_SEES}.</p>}
                {others.length > 0 && <PeopleList label={`Also on ${name}`} people={others} />}
                {partners.length > 0 && <p>EPL {partners.length === 1 ? "partner" : "partners"}: {new Intl.ListFormat("en").format(partners)}. They see {PARTNER_SEES}.</p>}
                {keys.length > 0 && <TeamKeys team={name} keys={keys} />}
              </div>
            </More>
          </li>
        ))}
      </ul>
    </section>
  );
}
