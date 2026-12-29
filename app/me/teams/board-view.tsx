import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { EmptyState } from "@/components/ctp/empty-state";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { AllBadges, BadgeRow } from "@/components/team-badges/team-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { weeksInWords } from "@/lib/team-badges/board";
import type { BoardPlace } from "@/lib/team-badges/access";
import type { TeamBoard } from "@/lib/team-badges/service";
import { cn } from "@/lib/utils";

import { DashboardFrame, type DashboardFrameProps } from "../dashboard-frame";

const TEAMS = "/me/teams";
const address = (path: string, place: BoardPlace, sprint: number) => `${path}?board=${encodeURIComponent(place.id)}&sprint=${sprint}`;

/** A few links to choose from, with the one that's open now. */
function Choice({ label, of }: { label: string; of: { href: string; text: string; here: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {of.map(({ href, text, here }) => <Link key={href} href={href} aria-current={here ? "page" : undefined} className={cn("rounded-full border border-border px-3 py-1 text-sm hover:bg-accent hover:text-accent-foreground", here && "border-primary bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground")}>{text}</Link>)}
    </nav>
  );
}

/** Every team's badges, and the best teams of a sprint. It ranks teams and never people, and shows only the first three places. */
export function BoardView({ frame, places, board: { place, set, sprints, sprint, weeks, running, top, movedUp, teams } }: { frame: DashboardFrameProps; places: BoardPlace[]; board: TeamBoard }) {
  return (
    <DashboardFrame
      {...frame}
      title="Every team's badges"
      description={`What the teams of ${place.name} finished together.`}
      actions={top.length > 0 ? <Button asChild variant="outline"><Link href={address(`${TEAMS}/recap`, place, sprint)}>Show on a projector</Link></Button> : <></>}
      who={<>Fellows, TAs, instructors and CTP staff can open this page. It ranks teams and never people, and it doesn&apos;t say who has or hasn&apos;t turned in homework. <Link href="/docs/your-team#all-teams" className="text-link underline underline-offset-4">How it works</Link></>}
    >
      {places.length > 1 && <Choice label="Cohort and track" of={places.map((one) => ({ href: `${TEAMS}?board=${encodeURIComponent(one.id)}`, text: one.name, here: one.id === place.id }))} />}
      {sprints.length > 1 && <Choice label="Sprint" of={sprints.map((one) => ({ href: address(TEAMS, place, one), text: `Sprint ${one}`, here: one === sprint }))} />}
      {sprint > 0 && (
        <AdvancementCard id="top" title={`Top teams in Sprint ${sprint}`}>
          <p>{weeksInWords(weeks)}, by badges earned{running ? " so far" : ""}. Each sprint starts everyone fresh.</p>
          {top.length === 0 ? (
            <p className="text-muted-foreground">No badges in this sprint yet.</p>
          ) : (
            <ol aria-label="Top teams" className="grid divide-y divide-border">
              {top.map(({ place: at, team, badges }) => (
                <li key={team.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 py-4 first:pt-0 last:pb-0">
                  <span className="w-6 font-heading text-2xl font-semibold"><span className="sr-only">Place </span>{at}</span>
                  <span className="min-w-32 flex-1 font-semibold break-words">{team.name} {team.yours && <Badge variant="secondary">Your team</Badge>}</span>
                  <BadgeRow set={set} badges={badges} label={`Badges of ${team.name} in Sprint ${sprint}`} />
                  <span className="w-20 text-sm sm:text-right">{badges.length} {badges.length === 1 ? "badge" : "badges"}</span>
                </li>
              ))}
            </ol>
          )}
        </AdvancementCard>
      )}
      {movedUp.length > 0 && (
        <AdvancementCard id="moved-up" title={`Moved up after Sprint ${sprint}`}>
          <p>New levels on the Fellow Engineer ladder. Say congratulations.</p>
          <ul aria-label="Moved up" className="grid gap-4 sm:grid-cols-2">
            {movedUp.map(({ name, image, profile, level, picture, team }) => (
              <li key={profile} className="flex min-w-0 items-center gap-3">
                <span aria-hidden="true" className="flex shrink-0"><UserAvatar name={name} image={image} /></span>
                <span className="min-w-0 flex-1 break-words"><AppLink href={profile!} className="font-medium text-link underline underline-offset-4">{name}</AppLink>{team && <span className="block text-sm text-muted-foreground">{team}</span>}</span>
                <img src={picture} alt={`${level} badge`} width={512} height={512} className="size-14 shrink-0 rounded-full" />
              </li>
            ))}
          </ul>
        </AdvancementCard>
      )}
      {teams.length === 0 ? (
        <EmptyState title="No teams yet" body="They're here once CTP makes them." />
      ) : (
        <AdvancementCard id="all" title="All the badges">
          <div className="grid gap-6 md:grid-cols-2">
            {teams.map(({ id, name, project, yours, badges, streak }) => (
              <article key={id} aria-labelledby={`team-${id}`} className="grid content-start gap-4 rounded-lg border border-border p-4">
                <div>
                  <h3 id={`team-${id}`} className="font-heading text-lg font-semibold break-words">{name} {yours && <Badge variant="secondary">Your team</Badge>}</h3>
                  {project && <p className="text-sm break-words text-muted-foreground">{project}</p>}
                </div>
                {badges.length === 0 ? <p className="text-sm text-muted-foreground">No badges yet.</p> : <AllBadges set={set} team={name} badges={badges} streak={streak} size="sm" as="h4" />}
              </article>
            ))}
          </div>
        </AdvancementCard>
      )}
    </DashboardFrame>
  );
}
