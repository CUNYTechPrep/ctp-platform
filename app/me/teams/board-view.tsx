import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { EmptyState } from "@/components/ctp/empty-state";
import { FullScreenLink } from "@/components/ctp/full-screen";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { AllBadges } from "@/components/team-badges/team-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { appInWords, weeksInWords } from "@/lib/team-badges/board";
import type { BoardPlace } from "@/lib/team-badges/access";
import type { TeamBoard } from "@/lib/team-badges/service";

import { DashboardFrame, type DashboardFrameProps } from "../dashboard-frame";
import { Choice } from "./choice";

const TEAMS = "/me/teams";
const address = (path: string, place: BoardPlace, sprint: number) => `${path}?board=${encodeURIComponent(place.id)}&sprint=${sprint}`;

/** What every team earned in a sprint, from A to Z. It ranks nobody, and a team without a badge has nothing that says so. */
export function BoardView({ frame, places, work = false, board: { place, set, sprints, sprint, weeks, running, apps, movedUp, teams } }: { frame: DashboardFrameProps; places: BoardPlace[]; /** They may see who does what on these teams. */ work?: boolean; board: TeamBoard }) {
  const any = teams.some(({ badges }) => badges.length > 0);
  return (
    <DashboardFrame
      {...frame}
      title="Sprint recap"
      description={`What the teams of ${place.name} finished together.`}
      actions={
        <>
          {work && <Button asChild variant="outline"><Link href={`${TEAMS}/work?board=${encodeURIComponent(place.id)}`}>Who&apos;s doing what</Link></Button>}
          {sprint > 0 && any && <FullScreenLink href={address(`${TEAMS}/recap`, place, sprint)} />}
        </>
      }
      who={<>Fellows, TAs, instructors and CTP staff can open this page. It doesn&apos;t say who has or hasn&apos;t turned in homework. <Link href="/docs/your-team#sprint-recap" className="text-link underline underline-offset-4">How it works</Link></>}
    >
      {places.length > 1 && <Choice label="Cohort and track" of={places.map((one) => ({ href: `${TEAMS}?board=${encodeURIComponent(one.id)}`, text: one.name, here: one.id === place.id }))} />}
      {sprints.length > 1 && <Choice label="Sprint" of={sprints.map((one) => ({ href: address(TEAMS, place, one), text: `Sprint ${one}`, here: one === sprint }))} />}
      {movedUp.length > 0 && (
        <AdvancementCard id="moved-up" title={`Moved up after Sprint ${sprint}`}>
          <p>New levels on the Fellow Engineer ladder. Say congratulations.</p>
          <ul aria-label="Moved up" className="grid gap-4 sm:grid-cols-2">
            {movedUp.map(({ name, image, profile, level, picture }) => (
              <li key={profile} className="flex min-w-0 items-center gap-3">
                <span aria-hidden="true" className="flex shrink-0"><UserAvatar name={name} image={image} /></span>
                <span className="min-w-0 flex-1 break-words"><AppLink href={profile!} className="font-medium text-link underline underline-offset-4">{name}</AppLink></span>
                <img src={picture} alt={`${level} badge`} width={512} height={512} className="size-14 shrink-0 rounded-full" />
              </li>
            ))}
          </ul>
        </AdvancementCard>
      )}
      {teams.length === 0 ? (
        <EmptyState title="No teams yet" body="They're here once CTP makes them." />
      ) : (
        <AdvancementCard id="teams" title={sprint > 0 ? `Sprint ${sprint} recap` : "Badges so far"}>
          {sprint > 0 && <p>{weeksInWords(weeks)}{running ? ", so far" : ""}. Teams go from A to Z.</p>}
          {apps.length > 0 && <ul aria-label="For each app" className="grid gap-1">{apps.map((app) => <li key={app.name} className="font-medium break-words">{appInWords(app, running)}</li>)}</ul>}
          {!any && <p className="text-muted-foreground">No badges {running || sprint === 0 ? "yet" : "in this sprint"}.</p>}
          <div className="grid items-start gap-6 md:grid-cols-2">
            {teams.map(({ id, name, noProject, project, yours, badges, streak }) => (
              <article key={id} aria-labelledby={`team-${id}`} className="grid content-start gap-4 rounded-lg border border-border p-4">
                <div>
                  <h3 id={`team-${id}`} className="font-heading text-lg font-semibold break-words">{name} {yours && <Badge variant="secondary">Your team</Badge>}</h3>
                  {noProject && <p className="text-sm text-muted-foreground">No project. It earns badges for homework.</p>}
                  {project && <p className="text-sm break-words text-muted-foreground">{project}</p>}
                </div>
                <AllBadges set={set} team={name} badges={badges} streak={streak} size="sm" as="h4" />
              </article>
            ))}
          </div>
        </AdvancementCard>
      )}
    </DashboardFrame>
  );
}
