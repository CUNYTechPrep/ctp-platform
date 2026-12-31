import type { Claim, PickedFrom, PickedTurns } from "@/lib/homework/entry";
import { cn } from "@/lib/utils";

const FROM: Record<PickedFrom, string> = { session: "a coding session", interview: "an interviewer chat", drawing: "a drawing chat" };
export const pickedInWords = (from: PickedFrom) => FROM[from];
/** Whether a claim shows turns from a chat, and not a link. */
export const hasTurns = ({ picked, turns }: Claim) => Boolean(picked?.length || turns?.trim());
export const turnsInWords = ({ picked }: Claim) => (picked?.length ? `A few turns from ${pickedInWords(picked[0]!.from)}` : "A few turns you pasted");

/** Turns a fellow picked from a chat, the way everyone who reads the entry sees them. `by` is who picked them: "you", or a name. */
export function PickedTurnsToRead({ picked: { from, turns }, by, className }: { picked: PickedTurns; by: string; className?: string }) {
  return (
    <figure className={cn("grid min-w-0 gap-2", className)}>
      <figcaption className="text-sm text-muted-foreground">
        From {FROM[from]}, picked by {by}
      </figcaption>
      <ol className="grid gap-3 rounded-lg bg-muted p-4">
        {turns.map(({ who, text, gap }, index) => (
          <li key={index} className="grid min-w-0 gap-0.5">
            {gap && <span className="mb-2 text-sm text-muted-foreground">[Part of the chat is left out here]</span>}
            <span className="text-sm font-semibold">{who !== "You" ? who : by === "you" ? "You" : `${by[0]!.toUpperCase()}${by.slice(1)}`}</span>
            <span className="wrap-anywhere whitespace-pre-wrap">{text}</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}
