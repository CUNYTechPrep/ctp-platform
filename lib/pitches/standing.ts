// The one line at the top of a fellow's project homework: what's turned in, and until when it can change.

import { formatClassTime } from "../homework/weeks";
import type { PitchPage } from "./rules";

const until = (at: string | null) => (at === null ? "until your next class starts, which has no date yet" : `until ${formatClassTime(new Date(at))}`);

/** What the server has for them, also when another tab saved it. `pitch` is one that's on the list, `off` one that an instructor took off it, and `theirs` one for class credit. */
export type Has = { pitch: boolean; off: boolean; theirs: boolean; vote: boolean };

export function standing({ pitches, votes }: Pick<PitchPage, "pitches" | "votes">, has: Has, { gone, excused, onTeam = false }: { /** They have to pick again. */ gone: boolean; /** They asked to be excused, or are. */ excused: boolean; /** They have a team already. */ onTeam?: boolean }): string {
  if (has.theirs) return `Your pitch is turned in. You'd use it for class credit, so it's your project, alone or with a team, and you don't rank anything.${pitches.open ? ` You can change your pitch ${until(pitches.until)}.` : ""}`;
  const talk = excused ? "" : " Talk to your TA or instructor.";
  if (!has.vote) {
    if (has.off && onTeam) return "An instructor took your pitch off the list. You're on a team already, so you don't have to rank anything.";
    if (!votes.open) return `Rankings are closed, and you didn't rank any projects.${talk}`;
    if (has.off) return `An instructor took your pitch off the list, so now rank your choices. You can do that ${until(votes.until)}.`;
    if (has.pitch) return `Your pitch is on the list. Now rank your choices, because this homework is turned in once you do. You can do that ${until(votes.until)}.`;
    return pitches.open ? `Nothing is turned in yet. You can pitch ${until(pitches.until)}, and rank your choices ${until(votes.until)}.` : `Nothing is turned in yet. You can rank your choices ${until(votes.until)}.`;
  }
  if (!votes.open) return "Your ranking is turned in. Rankings are closed, so nothing can change anymore.";
  if (gone) return `Your ranking is turned in, but something in it isn't on the list anymore. You can change it ${until(votes.until)}.`;
  return `Your ranking is turned in. You can change it ${until(votes.until)}.${has.pitch && pitches.open ? ` You can change your pitch ${until(pitches.until)}.` : ""}`;
}

/** What the page says once their pitch is saved. */
export const pitchSaved = (theirs: boolean, vote: boolean, off = false) => (off ? "Your pitch is saved. It's off the list until an instructor puts it back." : theirs ? "Your pitch is saved, and it's your project." : vote ? "Your pitch is saved." : "Your pitch is saved. Now rank your choices.");

/** What it says once it's withdrawn. `ranked` is whether it was in their own ranking. */
export function withdrawn(vote: boolean, ranked: boolean): string {
  if (!vote) return "Your pitch is withdrawn. Rank your choices to turn this homework in.";
  return ranked ? "Your pitch is withdrawn. It leaves an empty place in your ranking, so change that and save." : "Your pitch is withdrawn. Your ranking still counts.";
}
