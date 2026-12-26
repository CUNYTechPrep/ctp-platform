import { AppLink } from "@/components/ctp/app-link";
import type { FlaggedAnswer } from "@/lib/homework/share";

/** The answers to go through in a homework review, each a link to the work. */
export function FlaggedList({ answers, back }: { answers: FlaggedAnswer[]; /** Goes on the end of each link, so the work links back to this list. */ back: string }) {
  return (
    <ol className="divide-y divide-border rounded-lg border border-border bg-card">
      {answers.map(({ submissionId, fellow, left, week, title, note }) => (
        <li key={submissionId} className="relative grid gap-1 p-4 hover:bg-muted/60">
          <p className="text-sm text-muted-foreground">
            Week {week}, {title}
          </p>
          <AppLink href={`/homework/review/${submissionId}${back}`} aria-label={`${fellow}, ${title}`} className="w-fit font-medium after:absolute after:inset-0 hover:underline hover:underline-offset-4">
            {fellow}
          </AppLink>
          {left && <span className="text-xs text-muted-foreground">Not in this section anymore</span>}
          {note && <p className="whitespace-pre-wrap break-words">{note}</p>}
        </li>
      ))}
    </ol>
  );
}
