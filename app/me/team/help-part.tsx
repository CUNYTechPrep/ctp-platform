import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import type { TeamProgress } from "@/lib/team-badges/service";

import { LinkedTeamPart } from "./linked-team";

const LIST = new Intl.ListFormat("en", { type: "conjunction" });

/** The teams that this one helps, and what could use a review there. One that's in its app too has its pull requests there. */
export function HelpPart({ team: { id, app, help }, of }: { team: TeamProgress; of: string }) {
  if (help.length === 0) return null;
  return (
    <AdvancementCard id={`help-${id}`} title={`Teams you help${of}`}>
      <p>
        You review each other&apos;s pull requests. A review fits Collaboration in your weekly entry, like one in your own team.{" "}
        <Link href="/docs/your-team#teams-that-yours-is-connected-with" className="text-link underline underline-offset-4">What these teams see</Link>
      </p>
      {help.map(({ name, about, others, teams }) => {
        const above = others.filter((one) => !teams.some((team) => team.id === one.id));
        return (
          <div key={name} role="group" aria-label={name} className="grid gap-4 border-t border-border pt-4">
            <p className="break-words"><strong className="font-semibold">{name}</strong> with {LIST.format(others.map((one) => one.name))}. <span className="text-muted-foreground">{about}</span></p>
            {teams.length > 0 && <ul className="divide-y divide-border">{teams.map((team) => <LinkedTeamPart key={team.id} team={team} />)}</ul>}
            {above.length > 0 && <p className="text-sm">The pull requests of {LIST.format(above.map((one) => one.name))} are {above.every((one) => app?.others.some(({ id: other }) => other === one.id)) ? `under Part of ${app!.name}` : "above"}.</p>}
          </div>
        );
      })}
    </AdvancementCard>
  );
}
