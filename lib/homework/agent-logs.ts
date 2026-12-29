// The chats and sessions this browser keeps, for the list on a fellow's own dashboard. The server gives
// the names and the links, and never learns which chats there are: the page looks for
// them in the browser's storage (docs/homework.md). No server code, so the page can use it.

import { lineInWords, whoSaid } from "./chat-file";
import type { DiagramType } from "./diagram-types";
import { firstTurn, MAX_LOG_CHARS } from "./ai-log";
import { safeTurns, type PickedFrom, type PickedTurn, type PickedTurns } from "./entry";
import { replyLines } from "./draw-replies";
import { isTheirs, type ChatLine } from "./interview-state";
import { chatKey, readChat } from "./kept-chat";
import { drawChatKey, readDrawChats, type DrawMessage } from "./kept-draw-chat";
import { isTooOld, readSession, sessionKeys, type Session } from "./kept-sessions";

export type LogHomework = { itemId: string; week: number; title: string; href: string | null; /** The exercise's own type of diagram. */ type: DiagramType };
export type AgentLogsFor = { userId: string; homework: LogHomework[]; /** Their self-advocacy for the week, to use a chat in. */ entry: { title: string; href: string } | null };

/** A chat on one piece of homework. */
export type KeptChatLog = { id: string; itemId: string } & ({ kind: "interview"; lines: ChatLine[] } | { kind: "drawing"; /** Which drawing, when the exercise has more than one. */ number: number | null; messages: DrawMessage[] });

/** All of this browser's storage that belongs to one account's chats and sessions. Nobody else's keys are even read. */
export function keptPairs(storage: Pick<Storage, "key" | "length" | "getItem">, userId: string): [key: string, value: string][] {
  const mine = [chatKey(userId, ""), drawChatKey(userId, "", false), sessionKeys(userId)];
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key) => key !== null);
  return keys.filter((key) => mine.some((start) => key.startsWith(start) && key.length > start.length)).sort().map((key) => [key, storage.getItem(key) ?? ""]);
}

/** The chats in there. Whatever isn't a chat is left out. */
export function readChats(pairs: [key: string, value: string][], userId: string): KeptChatLog[] {
  const [interview, drawing] = [chatKey(userId, ""), drawChatKey(userId, "", false)];
  return pairs.flatMap(([key, value]): KeptChatLog[] => {
    if (key.startsWith(interview)) {
      const lines = readChat(value);
      return lines.length > 0 ? [{ id: key, itemId: key.slice(interview.length), kind: "interview", lines }] : [];
    }
    if (!key.startsWith(drawing)) return [];
    const chats = readDrawChats(value);
    return chats.flatMap((messages, index): KeptChatLog[] => (messages.length > 0 ? [{ id: `${key}:${index}`, itemId: key.slice(drawing.length), kind: "drawing", number: chats.length > 1 ? index + 1 : null, messages }] : []));
  });
}

/** The sessions in there, the newest first. */
export const readSessions = (pairs: [key: string, value: string][], userId: string, now: Date): Session[] =>
  pairs
    .flatMap(([key, value]) => (key.startsWith(sessionKeys(userId)) ? (readSession(key, value) ?? []) : []))
    .filter((session) => !isTooOld(session, now))
    .sort((a, b) => b.at.localeCompare(a.at));

export type Turn = { who: string; theirs: boolean; text: string; /** What a copy has, when it isn't only the text. */ copied?: string };

/** Who said what, in order, in the words the homework page has. */
export function turnsOf(log: KeptChatLog, type: DiagramType): Turn[] {
  if (log.kind === "interview") return log.lines.map((line) => ({ who: whoSaid(line), theirs: isTheirs(line.kind), text: lineInWords(line, type) }));
  return log.messages.flatMap((message) => [
    { who: "You", theirs: true, text: message.text },
    { who: "Reply", theirs: false, text: replyLines(message, type).join("\n") },
  ]);
}

/** The whole chat, to paste somewhere. */
export const turnsAsText = (turns: Turn[]) => turns.map(({ who, text }) => `${who}\n${text}`).join("\n\n");

/** A session, turn by turn. A copy says who said it, the way the entry's box for turns has it. */
export function sessionTurns(text: string): Turn[] {
  const at = firstTurn(text);
  if (at < 0) return [{ who: "Session", theirs: false, text }];
  const before = text.slice(0, at).trim();
  const turns = text.slice(at).split(/\n(?=(?:You|Agent): )/).map((turn): Turn => {
    const copied = turn.trim();
    const theirs = copied.startsWith("You: ");
    return { who: theirs ? "You" : "Agent", theirs, text: copied.replace(/^(?:You|Agent): /, ""), copied };
  });
  return before ? [{ who: "Session", theirs: false, text: before }, ...turns] : turns;
}

const SPEAKER: Record<PickedFrom, PickedTurn["who"]> = { session: "Agent", interview: "Interviewer", drawing: "Reply" };

/**
 * The turns of a chat, ready to pick from: the way they'd be saved, so what someone checks is what staff read. Text that doesn't say who
 * said what is cut at its empty lines, because all of it together can't be picked from.
 */
export function turnsToPick(from: PickedFrom, turns: Turn[]): PickedTurn[] {
  return turns
    .flatMap(({ who, theirs, text }): PickedTurn[] => (who === "Session" ? text.split(/\n\s*\n/).map((part) => ({ who: "Session" as const, text: part })) : [{ who: theirs ? "You" : SPEAKER[from], text }]))
    .map(({ who, text }) => ({ who, text: safeTurns(text).trim() }))
    .filter(({ text }) => text !== "");
}

/** Whether anything of this chat is in what they picked, and which turns. It goes by the words, because an entry doesn't say which chat. */
export const pickedOf = (from: PickedFrom, turns: PickedTurn[], picked: PickedTurns[]): Set<number> => {
  const mine = picked.filter((one) => one.from === from).flatMap((one) => one.turns);
  return new Set(turns.flatMap((turn, index) => (mine.some(({ who, text }) => who === turn.who && text === turn.text) ? [index] : [])));
};

/** What goes to Claude to find good turns. The last part of a long one, from the start of a turn. */
export function turnsToSend(turns: PickedTurn[]): string {
  const lines = turns.map(({ who, text }) => (who === "Session" ? text : `${who === "You" ? "You" : "Agent"}: ${text}`));
  let text = "";
  for (const line of lines.reverse()) {
    const longer = text ? `${line}\n\n${text}` : line;
    if (longer.length > MAX_LOG_CHARS) return text || line.slice(-MAX_LOG_CHARS);
    text = longer;
  }
  return text;
}

const words = (text: string) => text.replace(/\s+/g, " ").trim();

/** Where a suggestion ("You: …", "Agent: …") is in the turns. Empty when it can't be found. */
export function suggestedAt(suggestion: string, turns: PickedTurn[]): number[] {
  const parts = suggestion.split(/\n+(?=(?:You|Agent): |\[…\])/).flatMap((part) => {
    const [, who, said] = /^(You|Agent): ([\s\S]+)$/.exec(part.trim()) ?? [];
    return who && said ? [{ who, said: words(said) }] : [];
  });
  const found: number[] = [];
  /** Where the part before this one ends in its turn. */
  let end = 0;
  for (const { who, said } of parts) {
    const last = found.at(-1) ?? -1;
    // Text that doesn't say who said what can have more than one part in it. A turn of someone has one.
    const from = (turn: PickedTurn, index: number) => (index > last ? 0 : index === last && turn.who === "Session" ? end : Infinity);
    const at = turns.findIndex((turn, index) => (turn.who === "Session" || (turn.who === "You") === (who === "You")) && words(turn.text).includes(said, from(turn, index)));
    if (at < 0) return [];
    end = words(turns[at]!.text).indexOf(said, from(turns[at]!, at)) + said.length;
    if (at !== last) found.push(at);
  }
  return found;
}
