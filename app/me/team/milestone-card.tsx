import { Circle, CircleCheck, Flag } from "lucide-react";

import { AdvancementCard } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { formatClassTime } from "@/lib/homework/weeks";
import type { EarnedBadge } from "@/lib/team-badges/board";
import type { TeamProgress } from "@/lib/team-badges/service";
import { MILESTONE } from "@/lib/team-badges/sets";

const LINK = "text-link underline underline-offset-4";
const and = new Intl.ListFormat("en");
const some = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
const has = (badges: readonly EarnedBadge[], week: number) => badges.some((one) => one.badge === MILESTONE && one.week === week);

/** What the team planned for the next class, from its milestone on GitHub. */
export function MilestoneCard({ team: { id, name, repoUrl, badges, milestone }, of }: { team: TeamProgress; of: string }) {
  if (!milestone) return null;
  const { week, due, url, features, unseen, behind } = milestone;
  const done = features.filter((feature) => feature.done).length;
  return (
    <AdvancementCard id={`milestone-${id}`} title={`Week ${week} milestone${of}`} who="Everyone on the team now">
      {behind && (
        <div className="grid gap-1 rounded-lg border border-border bg-muted p-4">
          <p className="flex items-center gap-2 font-medium"><Flag className="size-4 shrink-0" aria-hidden="true" />{behind.features.length === 1 ? "One feature" : `${behind.features.length} features`} of Week {behind.week} {behind.features.length === 1 ? "is" : "are"} still open</p>
          <p className="break-words">{and.format(behind.features)}. Finish {behind.features.length === 1 ? "it" : "them"}, or your TPM can move {behind.features.length === 1 ? "it" : "them"} to a later week on GitHub. The badges you have stay yours.</p>
          <AppLink href={behind.url} className={`${LINK} w-fit`}>Open Week {behind.week} on GitHub</AppLink>
        </div>
      )}
      <p className="text-muted-foreground">Due by class on {formatClassTime(due)}.</p>
      {features.length === 0 ? (
        <p>Nothing is planned for Week {week} yet. Give a feature the Week {week} milestone on GitHub, and it shows up here. A week with nothing planned has no badge.</p>
      ) : (
        <>
          <p>{done} of {some(features.length, "feature")} done.</p>
          <ul aria-label={`Week ${week} features of ${name}`} className="grid divide-y divide-border">
            {features.map((feature) => (
              <li key={feature.number} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <AppLink href={feature.url} className={`${LINK} w-fit break-words`}>{feature.title}</AppLink>
                  <span className="text-sm text-muted-foreground">{feature.people.length > 0 ? and.format(feature.people) : "Nobody on the team is assigned"}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium">
                  {feature.done ? <CircleCheck className="size-5 text-primary" aria-hidden="true" /> : <Circle className="size-5 text-muted-foreground" aria-hidden="true" />}
                  {feature.done ? "Done" : "Open"}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {unseen && <p>This milestone has issues that the platform can&apos;t see yet, because they&apos;re from before the app was on your repo. Change something on each of them, like a label, and they count here.</p>}
      {features.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {has(badges, week) ? `The team has the Week ${week} milestone badge.` : `The team gets the Week ${week} milestone badge when every feature here is done.`} Your TPM keeps the list the right size on GitHub.
        </p>
      )}
      {(url ?? repoUrl) && <AppLink href={(url ?? repoUrl)!} className={`${LINK} w-fit`}>{url ? `Open Week ${week} on GitHub` : "Open the repo on GitHub"}</AppLink>}
    </AdvancementCard>
  );
}

/** Who does what for that week. By name, and it ranks nobody. */
export function WhoDoesWhat({ team: { id, name, people, milestone }, of }: { team: TeamProgress; of: string }) {
  if (!milestone) return null;
  return (
    <AdvancementCard id={`work-${id}`} title={`Who's doing what in Week ${milestone.week}${of}`} who="Your team, and your track's TAs, instructors and staff">
      <p className="text-muted-foreground">An issue counts for whoever it&apos;s assigned to on GitHub.</p>
      <ul aria-label={`Who's doing what on ${name}`} className="grid divide-y divide-border">
        {people.map((person, index) => {
          const { closed, open, closedInSprint, reviewedInSprint } = milestone.work[index]!;
          return (
            <li key={person.profile ?? index} className="flex items-start gap-3 py-4 first:pt-0 last:pb-0">
              <span aria-hidden="true" className="flex shrink-0"><UserAvatar name={person.name} image={person.image} /></span>
              <div className="grid min-w-0 flex-1 gap-1">
                <p className="break-words font-medium">{person.name}{person.you && <span className="font-normal text-muted-foreground"> (you)</span>}</p>
                {closed.length > 0 && <p className="break-words">Closed {closed.length}: {closed.join(", ")}</p>}
                <p className="break-words">{open.length > 0 ? `On now: ${open.join(", ")}` : "Nothing open"}</p>
                <p className="text-sm text-muted-foreground">This sprint: {some(closedInSprint, "issue")} closed, {some(reviewedInSprint, "pull request")} reviewed</p>
              </div>
            </li>
          );
        })}
      </ul>
    </AdvancementCard>
  );
}
