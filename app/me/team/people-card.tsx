import { Circle, CircleCheck } from "lucide-react";
import Link from "next/link";

import { AdvancementCard } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { UserAvatar } from "@/components/ctp/user-avatar";
import { Badge } from "@/components/ui/badge";
import type { TeamProgress } from "@/lib/team-badges/service";
import { HOMEWORK } from "@/lib/team-badges/sets";

const or = new Intl.ListFormat("en", { type: "disjunction" });
const some = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/**
 * Everyone on the team, by name: their role, what they do for the milestone, and whether their homework is done. The milestone can be a week
 * ahead of the homework, so each says its week. Of homework it has only done or not yet: never what's open, or that something was late or excused.
 */
export function PeopleCard({ team: { id, name, week, people, sprint, badges, milestone }, of }: { team: TeamProgress; of: string }) {
  const has = people.filter(({ done }) => done !== null);
  const done = has.filter((person) => person.done).length;
  const homework = week !== null && has.length > 0;
  const earned = badges.some((one) => one.badge === HOMEWORK && one.week === week);
  if (!homework && !milestone && !sprint) return null;
  return (
    <AdvancementCard id={`week-${id}`} title={`This week${of}`} who="Your team, and your track's TAs, instructors and staff">
      {homework && <p className="font-medium">{done} of {has.length} done with Week {week} homework.</p>}
      {sprint && (
        <p>
          {sprint.nobody.length === 0 ? `Every role has someone in Sprint ${sprint.number}.` : `Nobody is ${or.format(sprint.nobody)} in Sprint ${sprint.number} yet.`}{" "}
          <Link href={`/me/team/plan?sprint=${sprint.number}`} className="text-link underline underline-offset-4">{sprint.nobody.length === 0 ? "Change a role" : "Pick someone"}</Link>
        </p>
      )}
      <ul aria-label={`Who's on ${name}`} className="grid divide-y divide-border">
        {people.map((person, index) => {
          const work = milestone?.work[index];
          return (
            <li key={person.profile ?? index} className="flex items-start gap-3 py-4 first:pt-0 last:pb-0">
              <span aria-hidden="true" className="flex shrink-0"><UserAvatar name={person.name} image={person.image} /></span>
              <div className="grid min-w-0 flex-1 gap-1">
                <p className="break-words">
                  {person.profile ? <AppLink href={person.profile} className="font-medium text-link underline underline-offset-4">{person.name}</AppLink> : <span className="font-medium">{person.name}</span>}
                  {person.you && <span className="text-muted-foreground"> (you)</span>}
                </p>
                {person.roles.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {person.roles.map((role, at) => (
                      <Badge key={role} variant="secondary">
                        {at === 0 && <span className="sr-only">Has the role </span>}
                        {role}
                      </Badge>
                    ))}
                  </div>
                )}
                {homework && person.done !== null && (
                  <p className="flex items-center gap-1.5">
                    {person.done ? <CircleCheck className="size-4 shrink-0 text-primary" aria-hidden="true" /> : <Circle className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                    Week {week} homework {person.done ? "done" : "not yet"}
                  </p>
                )}
                {work && milestone && (
                  <>
                    <p className="break-words">{work.open.length > 0 ? `On now for Week ${milestone.week}: ${work.open.join(", ")}` : `Nothing open for Week ${milestone.week}`}</p>
                    {work.closed.length > 0 && <p className="break-words">Closed {work.closed.length} for Week {milestone.week}: {work.closed.join(", ")}</p>}
                    <p className="text-sm text-muted-foreground">This sprint: {some(work.closedInSprint, "issue")} closed, {some(work.reviewedInSprint, "pull request")} reviewed</p>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {homework && (
        <p className="text-sm text-muted-foreground">
          {earned ? `The team has the Week ${week} homework badge.` : `The team gets the Week ${week} homework badge when everyone is done.`}
          {done < has.length && " Someone might need a hand. Explain it or work side by side, and leave the code to them."}
        </p>
      )}
      {milestone && <p className="text-sm text-muted-foreground">An issue counts for whoever it&apos;s assigned to on GitHub.</p>}
    </AdvancementCard>
  );
}
