import Link from "next/link";

import { AdvancementCard, More } from "@/components/advancement/card";
import { KudosGiven } from "@/components/advancement/evidence";
import { KudosList } from "@/components/advancement/kudos-list";
import { LevelLadder, RoleLine } from "@/components/advancement/level-ladder";
import { NotesToRead } from "@/components/advancement/notes-to-read";
import { NewestClaims } from "@/components/advancement/newest-claims";
import { RubricRows } from "@/components/advancement/rubric";
import { WeekTable } from "@/components/advancement/week-table";
import { OwnClasses } from "@/components/attendance/own-classes";
import { RoleResults } from "@/components/team-plan/role-results";
import { StandupsBySprint } from "@/components/standup/standup-to-read";
import { Button } from "@/components/ui/button";
import { toWeekClasses } from "@/lib/attendance/marks";
import { ladderSteps, roleStops, type BadgeToSee } from "@/lib/badges/badges";
import { northStarNow } from "@/lib/badges/promotion-note";
import type { OwnAdvancement } from "@/lib/badges/own";

import { DashboardFrame, type DashboardFrameProps } from "../dashboard-frame";
import { OwnBadges } from "./own-badges";

/** Where a fellow stands, for themselves: the same counts and words that whoever decides about their level has. */
export function AdvancementView({ frame, badges, userId, now: at, own: { hasRoles: picksRoles, roles, section, level, ladder, weeks, classes, gave, semesters, entry, notes, standups } }: { frame: DashboardFrameProps; badges: BadgeToSee[]; userId: string; now: Date; own: OwnAdvancement }) {
  const now = weeks.find(({ current }) => current);
  // Someone who was never a fellow can have a role badge, and no level.
  const isOnLadder = badges.some(({ kind }) => kind === "LEVEL");
  // The track with the ladder is the one with roles on its teams, unless their team plans somewhere else. Someone else can have a badge from before.
  const hasRoles = (ladder && picksRoles) || roles.length > 0 || badges.some(({ kind }) => kind !== "LEVEL");
  const kudos = semesters.flatMap(({ thanks }) => thanks);
  return (
    <DashboardFrame
      {...frame}
      title="Your advancement"
      description={section ? `${section}.${now ? ` It's Week ${now.week}.` : ""}` : undefined}
      actions={
        entry ? (
          <Button asChild>
            <Link href={entry}>Write this week&apos;s entry</Link>
          </Button>
        ) : (
          <></>
        )
      }
      who={
        <>
          Your instructors and CTP staff can see this page, and your TAs see parts of it. Other fellows can&apos;t, apart from the badges you turn on and what your team sees.{" "}
          <Link href="/docs/advancement#who-sees-what" className="text-link underline underline-offset-4">
            Who sees what
          </Link>
        </>
      }
    >
      <AdvancementCard id="level" title="Level and badges" wide>
        {isOnLadder && (
          <>
            <LevelLadder steps={ladderSteps(level)} asks={ladder ? "#what-levels-ask" : undefined} northStar={northStarNow(notes)} />
            <p>Your instructor or the CTP staff of your track read your entries after each sprint&apos;s demo and decide.</p>
            {ladder && <RubricRows level={level} />}
          </>
        )}
        {hasRoles && (
          <section aria-labelledby="role-badges" className="grid gap-4 border-t border-border pt-5">
            <h3 id="role-badges" className="scroll-mt-20 font-heading text-lg font-semibold">
              Role badges
            </h3>
            <p>
              One for each role on a team, in any order.{" "}
              <Link href="/docs/your-team#role-badges" className="text-link underline underline-offset-4">
                What each asks for
              </Link>
            </p>
            <RoleLine stops={roleStops(badges, roles)} />
            {roles.length > 0 && (
              <More text="The roles you had, by sprint">
                <RoleResults results={roles} />
              </More>
            )}
          </section>
        )}
        {badges.length > 0 && <OwnBadges badges={badges} />}
      </AdvancementCard>
      {notes.length > 0 && (
        <AdvancementCard id="notes" title="After each sprint">
          <NotesToRead notes={notes} />
        </AdvancementCard>
      )}
      {section && (
        <AdvancementCard id="weeks" title="Week by week" wide>
          <WeekTable own weeks={weeks} classes={toWeekClasses(classes, at).map((one, index) => ({ ...one, cameraShare: classes[index]!.cameraShare }))} />
          <OwnClasses classes={classes} userId={userId} now={at} />
        </AdvancementCard>
      )}
      {(section || kudos.length > 0) && (
        <AdvancementCard id="kudos" title="Kudos for helping" who="Whoever wrote it sees it too">
          <KudosList kudos={kudos} />
          <KudosGiven gave={gave} />
        </AdvancementCard>
      )}
      {standups.length > 0 && (
        <AdvancementCard id="standups" title="Standup notes" who="Your team sees these too">
          <StandupsBySprint sprints={standups} name={null} />
          {standups.some(({ notes: all }) => all.some(({ open }) => open)) && <p>Does something here not match? Write your own version of that week. Both stay, and yours is first.</p>}
        </AdvancementCard>
      )}
      <AdvancementCard id="self-advocacy" title="Your self-advocacy" who="Staff see it once it's turned in">
        <NewestClaims semesters={semesters} />
      </AdvancementCard>
    </DashboardFrame>
  );
}
