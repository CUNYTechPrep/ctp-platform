// A fellow's chat with the interviewer as a text file. The page makes it from
// the lines it already shows, so there's nothing new to load or to guard.

import { HINT_ABOUT } from "./hint-rules";
import { FEEDBACK_NOTE, isTheirs, type ChatLine } from "./interview-state";

/** Who said a line, as the page and the file put it. */
export const whoSaid = ({ kind, tier }: Pick<ChatLine, "kind" | "tier">) => (isTheirs(kind) ? "You" : kind === "HINT" && tier ? `Hint ${tier} of 4: ${HINT_ABOUT[tier - 1]}` : kind === "FEEDBACK" ? "Feedback" : "Interviewer");

/** `now` is the fellow's own clock, so the date is the day it is where they are. */
export function chatFile({ title, lines, now }: { title: string; lines: ChatLine[]; now: Date }): { name: string; text: string } {
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return {
    name: `interview-${slug ? `${slug}-` : ""}${day}.txt`,
    text: [`${title}\nChat with the interviewer, downloaded ${day}`, ...lines.map((line) => `${whoSaid(line)}\n${line.text}${line.kind === "FEEDBACK" ? `\n\n${FEEDBACK_NOTE}` : ""}`)].join("\n\n") + "\n",
  };
}
