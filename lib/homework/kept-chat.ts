// A fellow's chat with the interviewer, the way their browser keeps it. The
// platform doesn't save what was said (docs/homework.md). No server code, so the
// page can use it.

import { ChatKind } from "../../generated/prisma/enums";
import { isDrawnHere } from "./kept-draw-chat";
import { isTheirs, MAX_KEPT_CHARS, MAX_KEPT_LINES, MAX_NOT_PUT_IN, MAX_NOT_PUT_IN_CHARS, type ChatLine } from "./interview-state";
import { changeToText } from "./table-changes";
import { isChanges, isSeenWork, moveSeen, type SeenWork } from "./work-changes";

/** One for each fellow and problem, so someone else who signs in on this computer doesn't see it. A fellow who becomes a TA starts another one. */
export const chatKey = (userId: string, itemId: string, looking = false) => `ctp-interview${looking ? "-looking" : ""}:${userId}:${itemId}`;

function isLine(value: unknown): value is ChatLine {
  if (typeof value !== "object" || value === null) return false;
  const { position, kind, text, tier, drawn, changed, seen } = value as Record<string, unknown>;
  return Number.isFinite(position) && (position as number) > 0 && typeof kind === "string" && Object.hasOwn(ChatKind, kind) && typeof text === "string" && text !== "" && text.length <= MAX_KEPT_CHARS && (tier === null || [1, 2, 3, 4].includes(tier as number)) && (drawn === undefined || isDrawnHere(drawn)) && (changed === undefined || isChanges(changed)) && (seen === undefined || isSeenWork(seen));
}

/**
 * Two places after everything that was said, for a message that only went to be drawn because no more
 * go to the interviewer. The platform counts its lines in whole numbers, so these are in between.
 */
export function placesBetween(lines: ChatLine[]): [number, number] {
  const last = lines.at(-1)?.position ?? 0;
  return [last + 0.0001, last + 0.0002];
}

/** The last changes they were shown, in words, when they aren't in the drawing. The interviewer sees the rest in their work. */
export function notPutIn(lines: ChatLine[]): string[] {
  const last = lines.flatMap(({ drawn }) => drawn ?? []).at(-1);
  if (!last?.answer || last.state === "used" || "problem" in last.answer) return [];
  return last.answer.changes.slice(0, MAX_NOT_PUT_IN).map((change) => changeToText(change).slice(0, MAX_NOT_PUT_IN_CHARS));
}

/** Their work at the last line they sent, or null in a chat from before this was kept. */
export const lastSeen = (lines: ChatLine[]): SeenWork | null => lines.flatMap(({ seen }) => seen ?? []).at(-1) ?? null;

/** What to keep of a new line and its reply. The work goes with it, and off the lines before. */
export const withSeen = (lines: ChatLine[], said: ChatLine[], seen: SeenWork, changed: string[]): ChatLine[] => [
  ...lines.flatMap(({ seen: old, ...line }) => (old ? [line] : [])),
  ...said.map((line, index) => (index === 0 && isTheirs(line.kind) ? { ...line, seen, ...(changed.length > 0 ? { changed } : {}) } : line)),
];

/** The lines to write again after a diagram was removed. `move` gives the new place of each one, or null. */
export const movedSeen = (lines: ChatLine[], move: (at: number) => number | null): ChatLine[] => lines.flatMap((line) => (line.seen ? [{ ...line, seen: moveSeen(line.seen, move) }] : []));

/** Leaves out whatever isn't a line, because anything can be in a browser's storage. */
export function readChat(stored: string | null): ChatLine[] {
  try {
    const value: unknown = JSON.parse(stored || "[]");
    return Array.isArray(value) ? mergeChat(value.filter(isLine)).slice(-MAX_KEPT_LINES) : [];
  } catch {
    return [];
  }
}

/** All of the lines in order, each once. A later list wins. */
export const mergeChat = (...lists: ChatLine[][]): ChatLine[] => [...new Map(lists.flat().map((line) => [line.position, line])).values()].sort((a, b) => a.position - b.position);
