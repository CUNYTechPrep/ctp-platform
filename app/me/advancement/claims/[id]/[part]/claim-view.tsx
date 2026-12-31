import Link from "next/link";

import { RouteList, RouteStop } from "@/components/ctp/route-list";
import { ClaimToRead } from "@/components/homework/entry-box";
import { Button } from "@/components/ui/button";
import { levelLabel } from "@/lib/badges/badges";
import type { Step } from "@/lib/badges/claim-history";
import type { Feedback } from "@/lib/badges/evidence";
import type { Claims, Dimension } from "@/lib/homework/entry";
import { shortDay } from "@/lib/homework/weeks";

import { DashboardFrame, type DashboardFrameProps } from "../../../../dashboard-frame";

const titleOf = (step: Step) => (step.is === "sent" ? (step.first ? "You turned it in" : step.at ? "You sent it again" : "You changed it") : step.accepted ? `Accepted as evidence${step.level ? ` for ${levelLabel(step.level)}` : ""}` : step.notYet ? "Not yet" : "Feedback");

function whereItStands(feedback: Feedback | null): string {
  if (!feedback) return "Nobody has read it yet.";
  if (feedback.changed) return "It changed after the feedback, so it's waiting for another look.";
  return feedback.accepted ? "It's accepted." : feedback.notYet ? "It isn't accepted yet." : "It has feedback, and it isn't accepted.";
}

function whatIsNext({ over, closed, week, feedback, canChange }: { over: boolean; closed: boolean; week: number; feedback: Feedback | null; canChange: boolean }): string {
  if (closed) return "You moved up after this answer, so this claim is closed. Your next ones are for your next level.";
  if (feedback?.notYet && canChange) return feedback.changed ? "You can still send it again before someone reads it." : "It stays open until it's accepted, and it's never late.";
  if (!over) return "You can still change it until the entry is due.";
  return `Week ${week} is over${feedback?.accepted ? " and this claim is accepted" : ""}, so it can't change anymore. Got something newer? Put it in this week's entry.`;
}

/** One claim from the first time it was turned in to where it stands now. */
export function ClaimView({ frame, part: { id, name }, week, claims, feedback, steps, over, closed = false, change, write }: { frame: DashboardFrameProps; part: { id: Dimension; name: string }; week: number; claims: Claims; feedback: Feedback | null; steps: Step[]; over: boolean; /** They moved up after a "not yet". */ closed?: boolean; /** Where they can change it now. */ change: string | null; /** This week's entry, while it isn't in. */ write: string | null }) {
  const isOpen = feedback?.notYet === true && !closed && change !== null;
  return (
    <DashboardFrame
      {...frame}
      back={{ href: "/me/advancement#self-advocacy", text: "Your advancement" }}
      title={`Your ${name} claim, Week ${week}`}
      description={`${whereItStands(feedback)} ${feedback ? "Every version someone answered and every answer is here, in order." : ""}`.trim()}
      who="You can see this, and so can the TAs of your section, your instructors and the CTP staff of your track. The TAs of other sections can read what your entry says now, without the answers. Other fellows can't."
    >
      <RouteList>
        {steps.map((step, index) => (
          <RouteStop key={index} done atTop>
            <div className="grid min-w-0 flex-1 gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <h2 className="font-semibold">{titleOf(step)}</h2>
                {step.at && <p className="text-sm text-muted-foreground">{shortDay(new Date(step.at))}</p>}
              </div>
              {step.is === "answer" ? step.note && <p className="break-words whitespace-pre-wrap">{step.note}</p> : step.claim ? <ClaimToRead claims={{ ...claims, [id]: step.claim }} dimension={id} by="you" /> : <p className="text-muted-foreground">This answer is from before the platform kept what you had written.</p>}
            </div>
          </RouteStop>
        ))}
      </RouteList>
      <div className="grid justify-items-start gap-3">
        <p>{whatIsNext({ over, closed, week, feedback, canChange: change !== null })}</p>
        {change ? (
          <Button asChild variant={isOpen && !feedback.changed ? "default" : "outline"}>
            <Link href={change}>{isOpen ? "Change it and send it again" : "Open the entry"}</Link>
          </Button>
        ) : (
          write && (
            <Button asChild>
              <Link href={write}>Write this week&apos;s entry</Link>
            </Button>
          )
        )}
      </div>
    </DashboardFrame>
  );
}
