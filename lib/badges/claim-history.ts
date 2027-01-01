// One part of a weekly entry from the first time it was turned in: every version someone answered, every answer, and what it says now. Pure.

import type { Claim } from "../homework/entry";
import type { PartFeedback, Round } from "./evidence";

export type Step =
  | { is: "sent"; /** Null when we didn't keep the words then. */ claim: Claim | null; /** The first time. */ first: boolean; /** Null when we don't know. They can change a part as they type until it's due. */ at: string | null }
  | ({ is: "answer" } & Omit<Round, "claim" | "resentAt">);

const wordsIn = ({ text, link, turns = "", picked = [] }: Claim) => JSON.stringify([text, link, turns, picked.map(({ from, turns: all }) => [from, all.map(({ who, text: said, gap = false }) => [who, said, gap])])]);
export const sameClaim = (a: Claim, b: Claim) => wordsIn(a) === wordsIn(b);

/** The oldest first. `submittedAt` is when they turned the entry in. */
export function claimHistory({ claim, rounds, submittedAt }: { claim: Claim; rounds: readonly Round[]; submittedAt: string | null }): Step[] {
  const steps: Step[] = [];
  let last: Claim | null = null;
  const sent = (now: Claim | null, at: string | null) => {
    const first = steps.length === 0;
    if (!first && (now === null || (last !== null && sameClaim(now, last)))) return;
    steps.push({ is: "sent", claim: now, first, at });
    last = now;
  };
  let at = submittedAt;
  for (const { claim: read, resentAt, ...answer } of rounds) {
    sent(read, at);
    steps.push({ is: "answer", ...answer });
    at = resentAt;
  }
  sent(claim, at);
  return steps;
}

/** The version that got the last answer, for next to what the part says now, and when they sent that one. */
export function answeredVersion(rounds: readonly Round[], submittedAt: string | null): { claim: Claim | null; at: string | null; first: boolean } | null {
  const last = rounds.at(-1);
  return last ? { claim: last.claim, at: rounds.length === 1 ? submittedAt : (rounds.at(-2)!.resentAt ?? null), first: rounds.length === 1 } : null;
}

/** The fellow has something to do: it isn't accepted, and they haven't sent anything since. */
export const asksForMore = ({ feedback }: PartFeedback) => feedback !== null && feedback.notYet && !feedback.changed;
