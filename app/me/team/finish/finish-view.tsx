import type { ReactNode } from "react";

import { AdvancementCard, READING } from "@/components/advancement/card";
import { SizeKey } from "@/components/team-plan/burndown";
import { IssuesTable, notesOf } from "@/components/team-plan/issues-card";
import { FinishSprint, KeepSprint, SprintDesk } from "@/components/team-plan/sprint-writer";
import { weeksInWords } from "@/lib/team-badges/board";
import { issuesOf, type SprintIssue } from "@/lib/team-plan/issues";
import { pointsIn } from "@/lib/team-plan/sizes";
import type { OwnSprint } from "@/lib/team-plan/sprints";

import { DashboardFrame, type DashboardFrameProps } from "../../dashboard-frame";
import { Choice } from "../../teams/choice";

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
/** Issue, who and size. */
const COLUMNS = "md:grid-cols-[minmax(0,1fr)_9.5rem_5.5rem] md:gap-x-4";
const issuesIn = (count: number) => `${count} ${count === 1 ? "issue" : "issues"}`;

/** Why it isn't done, as far as GitHub says. */
function whyNot(issue: SprintIssue): ReactNode[] {
  // Another team that waits for it doesn't say why it isn't done.
  const known = issue.pulls.length > 0 || issue.waitsFor.length > 0;
  return [...(known ? [] : [<span key="nothing">No pull request closes it yet</span>]), ...notesOf(issue, false)];
}

/** What isn't done and what is, each in a list. */
function Work({ team: { sprint, work, waits } }: { team: OwnSprint }) {
  if (!work) return null;
  const { issues } = issuesOf(work, waits);
  if (issues.length === 0) return <p>Nothing was planned on GitHub for this sprint.</p>;
  const [done, left] = [issues.filter(({ is }) => is === "done"), issues.filter(({ is }) => is !== "done")];
  return (
    <>
      {left.length > 0 && (
        <AdvancementCard id="left" title={`Goes back to the Backlog, ${issuesIn(left.length)}`}>
          <IssuesTable label="Goes back to the Backlog" issues={left} notes={whyNot} columns={COLUMNS} isDue={false} />
          <p className="rounded-lg bg-muted p-4">{left.length === 1 ? "It leaves this sprint when you finish it. Its size and who has it stay, and the Backlog says that it's" : "They leave this sprint when you finish it. Their size and who has them stay, and the Backlog says that they're"} left from Sprint {sprint}. Nothing changes on GitHub.</p>
        </AdvancementCard>
      )}
      <AdvancementCard id="done" title={`Done, ${done.length} of ${issuesIn(issues.length)}`}>
        <p>{pointsIn(done)} of {pointsIn(issues)} points.</p>
        <SizeKey />
        {done.length > 0 && <IssuesTable label="Done" issues={done} notes={() => []} columns={COLUMNS} isDue={false} />}
      </AdvancementCard>
    </>
  );
}

/** Why there's nothing to finish. Null when there is. */
const notNow = ({ sprint, stage, open, ends }: OwnSprint) =>
  stage === "finished" ? `Sprint ${sprint} is finished. What you did in it is on your team's page.`
  : stage === "plan" ? `Sprint ${sprint} hasn't started, so there's nothing to finish yet.`
  : open.retro ? null
  : `You can finish Sprint ${sprint} from an hour before class${ends ? ` on ${DAY.format(ends)}` : ", the last one of the sprint"}.`;

/** The end of a sprint: what's done, what isn't, the retro if it has one here, and the button that locks it. */
export function FinishPage({ frame, team, teams }: { frame: DashboardFrameProps; team: OwnSprint; /** Every team they plan with, this one too. */ teams: { id: string; name: string }[] }) {
  const { id, name, sprint, weeks, ends, tpm, plan, retro, hasRetro, open, before } = team;
  const several = teams.length > 1;
  const query = (of: string, more: Record<string, string> = {}) => new URLSearchParams({ ...more, ...(several && { team: of }) });
  const not = notNow(team);
  return (
    <DashboardFrame
      {...frame}
      back={{ href: `/me/team?${new URLSearchParams({ sprint: String(sprint), team: id })}`, text: "Your team" }}
      title={`Finish Sprint ${sprint}`}
      description={`${several ? `${name}. ` : ""}${weeksInWords(weeks)}${ends ? `, until class on ${DAY.format(ends)}` : ""}.`}
      who="Your team, and the TAs, instructors and staff of your track. CTP staff can see in the audit log who finished a sprint."
    >
      <KeepSprint sprint={sprint} />
      {several && <Choice label="Teams" of={teams.map((one) => ({ href: `/me/team/finish?${query(one.id)}`, text: one.name, here: one.id === id }))} />}
      {/* What someone typed stays on the page when a teammate finishes it meanwhile. */}
      <SprintDesk key={`${id} ${sprint}`} teamId={id} sprint={sprint} tpm={tpm} written={{ plan, retro }} open={open} finished={not !== null}>
        {not ? <p>{not}</p> : (
          <div data-wide="" className={`grid gap-8 ${READING}`}>
            <Work team={team} />
            <FinishSprint written={retro} retroIn={hasRetro ? null : weeks.at(-1)!} before={before} />
          </div>
        )}
      </SprintDesk>
    </DashboardFrame>
  );
}
