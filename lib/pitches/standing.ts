// The one line at the top of a fellow's project homework: what's turned in, and until when it can change.

import { formatClassTime } from "../homework/weeks";
import type { PitchPage } from "./rules";

const until = (at: string | null) => (at === null ? "until your next class starts, which has no date yet" : `until ${formatClassTime(new Date(at))}`);

/** `has` is what the server has for them, also when another tab saved it. */
export function standing({ pitches, votes }: Pick<PitchPage, "pitches" | "votes">, has: "pitch" | "vote" | null, { gone, excused }: { /** They have to pick again. */ gone: boolean; /** They asked to be excused, or are. */ excused: boolean }): string {
  if (has === "pitch") return pitches.open ? `Your pitch is turned in. You can change it ${until(pitches.until)}.` : "Your pitch is turned in. Pitches are closed, so it can't change anymore.";
  if (has === "vote") {
    if (!votes.open) return "Your vote is turned in. Votes are closed, so it can't change anymore.";
    return gone ? `Your vote is turned in, but something you picked isn't on the list anymore. You can pick again ${until(votes.until)}.` : `Your vote is turned in. You can change it ${until(votes.until)}.`;
  }
  if (!votes.open) return `Pitches and votes are closed, and you have neither.${excused ? "" : " Talk to your TA or instructor."}`;
  return pitches.open ? `Nothing is turned in yet. You can pitch ${until(pitches.until)}, or vote ${until(votes.until)}.` : `Nothing is turned in yet. Pitches are closed, and you can vote ${until(votes.until)}.`;
}
