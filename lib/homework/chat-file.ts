// A fellow's chat with the interviewer as a text file. The page makes it from
// the lines it already shows, so there's nothing new to load or to guard. The
// chat beside a drawing can be kept the same way.

import type { DiagramType } from "./diagram-types";
import { replyLines } from "./draw-replies";
import { HINT_ABOUT } from "./hint-rules";
import { feedbackNote, isTheirs, type ChatLine } from "./interview-state";

/** Who said a line, as the page and the file put it. */
export const whoSaid = ({ kind, tier }: Pick<ChatLine, "kind" | "tier">) => (isTheirs(kind) ? "You" : kind === "HINT" && tier ? `Hint ${tier} of 4: ${HINT_ABOUT[tier - 1]}` : kind === "FEEDBACK" ? "Feedback" : "Interviewer");

/** All of a line, with what goes under it on the page. `type` is the exercise's own type of diagram. */
export const lineInWords = ({ kind, text, drawn }: ChatLine, type: DiagramType) =>
  [text, ...(drawn ? [replyLines({ text, ...drawn }, type).join("\n")] : []), ...(kind === "FEEDBACK" ? [feedbackNote(text)] : [])].join("\n\n");

type File = { name: string; text: string };

/** `now` is the fellow's own clock, so the date is the day it is where they are. */
function fileOf(kind: string, title: string, about: string, parts: string[], now: Date): File {
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return {
    name: `${kind}-${slug ? `${slug}-` : ""}${day}.txt`,
    text: [`${title}\n${about}, downloaded ${day}`, ...parts].join("\n\n") + "\n",
  };
}

export const chatFile = ({ title, lines, type = "tables", now }: { title: string; lines: ChatLine[]; type?: DiagramType; now: Date }): File =>
  fileOf("interview", title, "Chat with the interviewer", lines.map((line) => `${whoSaid(line)}\n${lineInWords(line, type)}`), now);

/** What they asked to draw, and what came back each time, line by line. */
export const drawingChatFile = ({ title, turns, now }: { title: string; turns: { said: string; reply: string[] }[]; now: Date }): File =>
  fileOf("drawing", title, "What you asked to draw", turns.map(({ said, reply }) => `You\n${said}\n\nReply\n${reply.join("\n")}`), now);

/** A session with their coding agent, as the log helper cleaned it. */
export const sessionFile = ({ text, now }: { text: string; now: Date }): File => fileOf("log", "Coding agent session", "Cleaned by the log helper", [text], now);
