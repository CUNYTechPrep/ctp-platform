import { Circle, CircleCheck, Flag } from "lucide-react";
import { Fragment } from "react";

import { AdvancementCard } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { HelpIcon } from "@/components/ctp/help-icon";
import { formatClassTime } from "@/lib/homework/weeks";
import type { EarnedBadge } from "@/lib/team-badges/board";
import type { TeamProgress } from "@/lib/team-badges/service";
import { MILESTONE } from "@/lib/team-badges/sets";

const LINK = "text-link underline underline-offset-4";
const and = new Intl.ListFormat("en");
const some = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
const has = (badges: readonly EarnedBadge[], week: number) => badges.some((one) => one.badge === MILESTONE && one.week === week);

/** What the team planned for the next class, from its milestone on GitHub. */
export function MilestoneCard({ team: { id, name, repoUrl, repoLabels = [], badges, milestone }, of }: { team: TeamProgress; of: string }) {
  if (!milestone) return null;
  const { week, due, url, features, unseen, behind, ahead } = milestone;
  const done = features.filter((feature) => feature.done).length;
  return (
    <AdvancementCard id={`milestone-${id}`} title={`Week ${week} milestone${of}`} help={<HelpIcon about="your milestone" />}>
      {behind && (
        <div className="grid gap-1 rounded-lg border border-border bg-muted p-4">
          <p className="flex items-center gap-2 font-medium"><Flag className="size-4 shrink-0" aria-hidden="true" />{behind.features.length === 1 ? "One feature" : `${behind.features.length} features`} of Week {behind.week} {behind.features.length === 1 ? "is" : "are"} still open</p>
          <p className="break-words">{and.format(behind.features)}. Finish {behind.features.length === 1 ? "it" : "them"}, or your TPM can move {behind.features.length === 1 ? "it" : "them"} to a later week on GitHub. The badges you have stay yours.</p>
          <AppLink href={behind.url} className={`${LINK} w-fit`}>Open Week {behind.week} on GitHub</AppLink>
        </div>
      )}
      <p className="text-muted-foreground">Due by class on {formatClassTime(due)}.</p>
      {features.length === 0 ? (
        <p>Nothing is planned for Week {week} yet. On GitHub, give the feature&apos;s issue the label <code className="font-mono text-sm">type: feature</code>{repoLabels.length > 0 && <>, {repoLabels.length === 1 ? "your team's label" : "one of your team's labels"} {repoLabels.map((label, at) => <Fragment key={label}>{at > 0 && ", "}<code className="font-mono text-sm">{label}</code></Fragment>)}</>} and the milestone &quot;Week {week}&quot;, and it shows up here. A week with nothing planned has no badge.</p>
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
      {ahead.length > 0 && (
        <div className="grid gap-2 border-t border-border pt-4">
          <h3 className="font-medium">Coming up</h3>
          <ul aria-label={`Milestones of ${name} after Week ${week}`} className="grid gap-1.5">
            {ahead.map((one) => (
              <li key={one.week}>
                <AppLink href={one.url} className={LINK}>Week {one.week}</AppLink>, {some(one.features, "feature")}
              </li>
            ))}
          </ul>
        </div>
      )}
    </AdvancementCard>
  );
}
