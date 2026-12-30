// The one line at the top of a fellow's project homework: what's turned in, and until when it can change.

import { formatClassTime } from "../homework/weeks";
import { pickIsGone, type Picked, type PitchPage } from "./rules";

const until = (at: string | null) => (at === null ? "until your next class starts, which has no date yet" : `until ${formatClassTime(new Date(at))}`);

/** `has` is what the server has for them, also when another tab saved it. */
export function standing({ pitches, votes }: Pick<PitchPage, "pitches" | "votes">, has: { pitch: boolean; vote: boolean }, { gone, excused }: { /** They have to pick again. */ gone: boolean; /** They asked to be excused, or are. */ excused: boolean }): string {
  if (!has.pitch && !has.vote) {
    if (!votes.open) return `Pitches and votes are closed, and you have neither.${excused ? "" : " Talk to your TA or instructor."}`;
    return pitches.open ? `Nothing is turned in yet. You can pitch ${until(pitches.until)}, and vote ${until(votes.until)}.` : `Nothing is turned in yet. Pitches are closed, and you can vote ${until(votes.until)}.`;
  }
  const what = has.pitch && has.vote ? "Your pitch and your vote are" : has.pitch ? "Your pitch is" : "Your vote is";
  if (!votes.open) return `${what} turned in. Votes are closed, so nothing can change anymore.`;
  if (has.vote && gone) return `${what} turned in, but something you picked isn't on the list anymore. You can pick again ${until(votes.until)}.`;
  if (!has.pitch) return `${what} turned in. You can change it ${until(votes.until)}.`;
  const vote = has.vote ? `change your vote ${until(votes.until)}` : `vote for a backup ${until(votes.until)}`;
  return pitches.open ? `${what} turned in. You can change ${has.vote ? "your pitch" : "it"} ${until(pitches.until)}, and ${vote.replace("change ", "")}.` : `${what} turned in. Pitches are closed, and you can ${vote}.`;
}

/** What the page says once their pitch is withdrawn. `list` is what they can pick from. */
export function withdrawn(vote: PitchPage["vote"], list: readonly Picked[]): string {
  if (!vote) return "Your pitch is withdrawn. This homework isn't turned in anymore.";
  if (pickIsGone(vote, list, false)) return "Your pitch is withdrawn. Pick again under Your vote.";
  // They voted before they pitched, so both choices are there.
  if (vote.second !== null || list.length < 2) return "Your pitch is withdrawn. Your vote still counts, so you don't have to pick again.";
  return `Your pitch is withdrawn. Your backup is your first choice now. Pick a second one${vote.reason === "" ? ", say why," : ""} and save.`;
}
