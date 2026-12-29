import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { KudosGiven } from "@/components/advancement/evidence";
import { KudosList } from "@/components/advancement/kudos-list";
import { LevelLadder } from "@/components/advancement/level-ladder";
import { NotesToRead } from "@/components/advancement/notes-to-read";
import { NewestClaims } from "@/components/advancement/newest-claims";
import { RubricRows } from "@/components/advancement/rubric";
import { WeekTable } from "@/components/advancement/week-table";
import { OwnClasses } from "@/components/attendance/own-classes";
import { RoleResults } from "@/components/team-plan/role-results";
import { StandupsBySprint } from "@/components/standup/standup-to-read";
import { Button } from "@/components/ui/button";
import { ladderSteps, type BadgeToSee } from "@/lib/badges/badges";
import type { OwnAdvancement } from "@/lib/badges/own";

import { DashboardFrame, type DashboardFrameProps } from "../dashboard-frame";
import { OwnBadges } from "./own-badges";

/** Where a fellow stands, for themselves: the same counts and words that whoever decides about their level has. */
export function AdvancementView({ frame, badges, userId, now: at, own: { roles, section, level, ladder, weeks, classes, gave, semesters, entry, notes, standups } }: { frame: DashboardFrameProps; badges: BadgeToSee[]; userId: string; now: Date; own: OwnAdvancement }) {
  const now = weeks.find(({ current }) => current);
  // Someone who was never a fellow can have a role badge, and no level.
  const isOnLadder = badges.some(({ kind }) => kind === "LEVEL");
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
          You, your instructors and the CTP staff of your track can see what&apos;s here. Other fellows can&apos;t, apart from the badges you turn on. Your teammates see whether you&apos;re done with this week&apos;s homework.{" "}
          <Link href="/docs/advancement#who-sees-what" className="text-link underline underline-offset-4">
            Who sees what
          </Link>
        </>
      }
    >
      <AdvancementCard id="level" title="Level and badges">
        {isOnLadder && (
          <>
            <LevelLadder steps={ladderSteps(level)} />
            <p>Your instructor or the CTP staff of your track read your entries after each sprint&apos;s demo and decide.</p>
            {ladder && <RubricRows level={level} />}
          </>
        )}
        {badges.length > 0 && <OwnBadges badges={badges} />}
      </AdvancementCard>
      {roles.length > 0 && (
        <AdvancementCard id="role-badges" title="Role badges" who="You, your instructors and the staff of your track">
          <p>What each role asks for is counted from GitHub. Your instructors and the CTP staff give the badge.</p>
          <RoleResults results={roles} />
          <Link href="/me/team/roles" className="w-fit text-link underline underline-offset-4">Your team&apos;s roles in this sprint</Link>
        </AdvancementCard>
      )}
      {notes.length > 0 && (
        <AdvancementCard id="notes" title="After each sprint" who="You, your instructors and staff">
          <NotesToRead notes={notes} />
        </AdvancementCard>
      )}
      {section && (
        <AdvancementCard id="weeks" title="Week by week" who="You, your TAs and instructors, and staff">
          <WeekTable weeks={weeks} />
        </AdvancementCard>
      )}
      {classes.length > 0 && (
        <AdvancementCard id="attendance" title="Class attendance" who="You, your own TA and your instructors. Staff see it without the reasons">
          <OwnClasses classes={classes} userId={userId} now={at} />
        </AdvancementCard>
      )}
      {(section || kudos.length > 0) && (
        <AdvancementCard id="kudos" title="Kudos for helping" who="You, staff and whoever wrote it">
          <KudosList kudos={kudos} />
          <KudosGiven gave={gave} />
        </AdvancementCard>
      )}
      {standups.length > 0 && (
        <AdvancementCard id="standups" title="Standup notes" who="You, your team, and the TAs, instructors and staff of your track">
          <StandupsBySprint sprints={standups} name="you" />
          <p>
            Does something here not match? <Link href="/me/team/plan?by=weeks" className="text-link underline underline-offset-4">Write your own version</Link>. Both stay, and yours is first.
          </p>
        </AdvancementCard>
      )}
      <AdvancementCard id="self-advocacy" title="Your self-advocacy" who="You and staff, once it's turned in">
        <NewestClaims semesters={semesters} />
      </AdvancementCard>
    </DashboardFrame>
  );
}
