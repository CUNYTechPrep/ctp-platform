import { Circle, CircleCheck, CircleDashed, CircleX, Wrench } from "lucide-react";
import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { RoleHelp } from "@/components/team-plan/role-helper";
import { Button } from "@/components/ui/button";
import { ROLE_BADGES, roleBadgeLabel } from "@/lib/badges/badges";
import { weeksInWords } from "@/lib/team-badges/board";
import type { RolePage } from "@/lib/team-badges/role-badges";
import { ROLE_GOALS, type MainDay, type RoleCheck, type RoleProgress } from "@/lib/team-badges/role-checks";

import { DashboardFrame, type DashboardFrameProps } from "../../../dashboard-frame";
import { Choice } from "../../../teams/choice";

const IS: Record<RoleCheck["is"], { text: string; Icon: typeof Circle; color: string }> = {
  done: { text: "Done", Icon: CircleCheck, color: "text-primary" },
  "so far": { text: "So far, so good", Icon: CircleDashed, color: "text-primary" },
  open: { text: "Still open", Icon: Circle, color: "text-muted-foreground" },
  missed: { text: "Not this sprint", Icon: CircleX, color: "text-muted-foreground" },
};
const DAY: Record<MainDay["is"], { text: string; Icon: typeof Circle; color: string }> = {
  green: { text: "Green", Icon: CircleCheck, color: "text-primary" },
  fixed: { text: "Fixed", Icon: Wrench, color: "text-primary" },
  red: { text: "Red", Icon: CircleX, color: "text-destructive" },
  "red now": { text: "Red now", Icon: CircleX, color: "text-destructive" },
  unknown: { text: "No build yet", Icon: CircleDashed, color: "text-muted-foreground" },
  ahead: { text: "To come", Icon: Circle, color: "text-muted-foreground" },
};
const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function Progress({ progress: { checks, days, link } }: { progress: RoleProgress }) {
  return (
    <>
      <ul aria-label="How you earn it" className="grid divide-y divide-border">
        {checks.map(({ goal, now, is }) => {
          const { text, Icon, color } = IS[is];
          return (
            <li key={goal} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-4 first:pt-0 last:pb-0">
              <span className="grid min-w-0 flex-1 basis-60 gap-0.5">
                <span className="font-medium">{goal}</span>
                <span className="text-muted-foreground">{now}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium"><Icon className={`size-5 ${color}`} aria-hidden="true" />{text}</span>
            </li>
          );
        })}
      </ul>
      {days && (
        <div className="grid gap-3">
          <h3 className="font-heading text-lg font-semibold">Main, day by day</h3>
          <ol className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
            {days.map(({ day, is }) => {
              const { text, Icon, color } = DAY[is];
              return (
                <li key={day} className="grid justify-items-center gap-1 rounded-lg border border-border px-2 py-3 text-center text-sm">
                  <span className="text-muted-foreground">{DATE.format(new Date(`${day}T12:00:00Z`))}</span>
                  <Icon className={`size-5 ${color}`} aria-hidden="true" />
                  <span className="font-medium">{text}</span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
      <AppLink href={link.href} className="w-fit text-link underline underline-offset-4">{link.text}</AppLink>
    </>
  );
}

function pickedInWords({ sprint: { sprint, weeks, is }, holder, yours }: RolePage["teams"][number], has: boolean): string {
  const when = `Sprint ${sprint}, ${weeksInWords(weeks)}`;
  if (!yours) return holder ? `Your team picked ${holder} for ${when}.` : `Nobody has this role for ${when} yet.`;
  if (is === "ahead") return `Your team picked you for ${when}. It starts after your Week ${weeks[0]! - 1} class.`;
  if (is === "over") return has ? `You had this role in ${when}, and you have the badge.` : `You had this role in ${when}.`;
  return `Your team picked you for ${when}. ${has ? "You have the badge already, and it stays yours." : "Hold these until it ends, and the badge is yours."}`;
}

/** One role: what its badge takes, how that's going for the one who has it, and what helps with the role for the whole team. */
export function RoleBadgeView({ frame, page: { role, name, has, teams } }: { frame: DashboardFrameProps; page: RolePage }) {
  const { about, goals } = ROLE_GOALS[role];
  return (
    <DashboardFrame
      {...frame}
      title={name}
      description={about}
      actions={<Button asChild variant="outline"><Link href="/me/team/roles">Who has which role</Link></Button>}
      who="Your team sees who has the role, and what helps with it. Only you see how your badge is going."
    >
      <Choice label="Role badges" of={ROLE_BADGES.map((one) => ({ href: `/me/team/roles/${one.toLowerCase()}`, text: roleBadgeLabel(one), here: one === role }))} />
      <div className="flex flex-wrap items-center gap-5">
        <img src={`/badges/${role.toLowerCase()}.webp`} alt={`${name} badge`} width={512} height={512} className="size-28 shrink-0 rounded-full" />
        <p className="max-w-prose min-w-0 flex-1 basis-60">{has ? <>You have this badge. <Link href="/me/advancement" className="text-link underline underline-offset-4">Choose whether others see it</Link>.</> : "It's counted from GitHub, and nobody grades it."}</p>
      </div>
      {teams.map((team) => (
        <div key={team.id} className="grid gap-8">
        <AdvancementCard id={`role-${team.id}`} title={team.name}>
          <p>{pickedInWords(team, has)}</p>
          {team.not && <p className="rounded-lg bg-muted p-4">{team.not}</p>}
          {team.progress ? <Progress progress={team.progress} /> : (
            <div className="grid gap-2">
              <h3 className="font-heading text-lg font-semibold">How you earn it</h3>
              <ul className="list-disc pl-5">{goals.map((goal) => <li key={goal}>{goal}</li>)}</ul>
            </div>
          )}
          {team.before.length > 0 && <p className="text-muted-foreground">You had it before: {team.before.map(({ sprint, earned, late }) => `Sprint ${sprint}${earned ? ", earned" : late ? ", picked too late to earn it" : ""}`).join("; ")}.</p>}
        </AdvancementCard>
        {team.helper && (
          <AdvancementCard id={`helper-${team.id}`} title={`For whoever is on ${name}${teams.length > 1 ? `, ${team.name}` : ""}`} who="Everyone on the team">
            <RoleHelp helper={team.helper} />
          </AdvancementCard>
        )}
        </div>
      ))}
    </DashboardFrame>
  );
}
