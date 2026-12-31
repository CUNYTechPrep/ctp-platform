import { Check, CircleDashed, MessageSquareText } from "lucide-react";
import Link from "next/link";

import { levelLabel } from "@/lib/badges/badges";
import type { Feedback, PartFeedback, SprintKudos } from "@/lib/badges/evidence";
import { DIMENSIONS, type Dimension } from "@/lib/homework/entry";
import { weeksInWords } from "@/lib/team-badges/board";
import { cn } from "@/lib/utils";

/** The feedback on one part, to read. Nothing without any. */
export function FeedbackToRead({ feedback, by = "Feedback", className }: { feedback: Feedback | null; by?: string; className?: string }) {
  if (!feedback) return null;
  const { accepted, notYet, level, note, changed } = feedback;
  if (!accepted && !notYet && !note && !changed) return null;
  return (
    <div className={cn("grid gap-1 rounded-lg bg-muted px-3 py-2 text-sm text-foreground", className)}>
      {accepted && (
        <p className="flex items-center gap-1.5 font-semibold">
          <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
          Accepted as evidence{level && ` for ${levelLabel(level)}`}
        </p>
      )}
      {notYet && (
        <p className="flex items-center gap-1.5 font-semibold">
          <CircleDashed className="size-4 shrink-0" aria-hidden="true" />
          Not yet
        </p>
      )}
      {note && (
        <p className="flex items-start gap-1.5">
          <MessageSquareText className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words whitespace-pre-wrap">
            <span className="font-semibold">{by}:</span> {note}
          </span>
        </p>
      )}
      {changed && <p>This part changed after the feedback, so it&apos;s waiting for another look.</p>}
    </div>
  );
}

/** The page with every version of one part, for the fellow who wrote it. */
export const claimHref = (submissionId: string, part: Dimension) => `/me/advancement/claims/${encodeURIComponent(submissionId)}/${part}`;

/** The feedback on one part for the fellow who wrote it, with the way to every version of it. */
export const OwnFeedback = ({ submissionId, week, part, state: { feedback } }: { submissionId: string; week: number; part: Dimension; state: PartFeedback }) =>
  feedback && (
    <div className="grid justify-items-start gap-1">
      <FeedbackToRead feedback={feedback} className="w-full" />
      <Link href={claimHref(submissionId, part)} className="text-sm text-link underline underline-offset-4">
        Every version and answer<span className="sr-only"> of {DIMENSIONS.find(({ id }) => id === part)!.name}, Week {week}</span>
      </Link>
    </div>
  );

const IS: Record<SprintKudos["is"], string> = { given: "Given", open: "Not yet", missing: "None given", excused: "Excused" };

/** Whether a fellow gave one kudos each sprint. */
export function KudosGiven({ gave, about }: { gave: SprintKudos[]; /** Their name, on a page for somebody else. */ about?: string }) {
  if (gave.length === 0) return null;
  return (
    <div className="grid gap-3">
      <h3 className="font-heading text-lg font-semibold">Kudos {about ? `${about} gave` : "you gave"}</h3>
      <p>{about ? "Fellows" : "You"} need one each sprint: say who helped {about ? "them" : "you"} in a weekly entry, and turn it in.</p>
      <ul className="flex flex-wrap gap-3">
        {gave.map(({ sprint, weeks, is }) => (
          <li key={sprint} className="flex min-w-44 items-start gap-2 rounded-lg border border-border px-3 py-2">
            {is === "given" ? <Check className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" /> : <CircleDashed className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />}
            <span className="grid">
              <span className="font-semibold">Sprint {sprint}</span>
              <span className="text-sm text-muted-foreground">
                {weeksInWords(weeks)}. {IS[is]}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
