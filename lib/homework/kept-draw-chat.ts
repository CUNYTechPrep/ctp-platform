// The chats about someone's drawings on one exercise, the way their browser keeps
// them. The platform doesn't save what was said (docs/homework.md). No server code,
// so the page can use it.

import type { Drawn } from "./describe-drawing";
import { MAX_DESCRIPTION_CHARS } from "./design-limits";
import type { DrawnHere } from "./interview-state";
import { DIAGRAM_TYPES, type DiagramType } from "./diagram-types";
import { PIECE_KINDS, SEQUENCE_CHANGE_KINDS, SYSTEM_CHANGE_KINDS, type TableChange } from "./table-changes";

export type DrawMessage = {
  text: string;
  /** Null while it's being drawn. */
  answer: Drawn | { problem: string } | null;
  /** What became of the changes. */
  state: "open" | "used" | "not-used" | "undone";
  /** The type of the diagram it was about. Older messages don't say. */
  type?: DiagramType;
  /** On messages from before `type`: whether it was about a system, and not only tables. */
  system?: boolean;
};

/** A place for one drawing's chat. */
export type KeptDrawChat = { read: () => DrawMessage[]; /** False when the browser refuses, for example because its storage is full. */ write: (messages: DrawMessage[]) => boolean };

export const MAX_KEPT_MESSAGES = 60;

/** One for each account and exercise. `looking` is for a TA or an instructor. */
export const drawChatKey = (userId: string, itemId: string, looking: boolean) => `ctp-drawing-chat${looking ? "-looking" : ""}:${userId}:${itemId}`;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isText = (value: unknown): value is string => typeof value === "string" && value.length <= 5 * MAX_DESCRIPTION_CHARS;
const isOneOf = (list: readonly string[], value: unknown) => typeof value === "string" && list.includes(value);

const isChange = (value: unknown): value is TableChange =>
  isObject(value) &&
  isOneOf([...SYSTEM_CHANGE_KINDS, ...SEQUENCE_CHANGE_KINDS], value.do) &&
  [value.table, value.to, value.label, value.from_column, value.to_column].every(isText) &&
  Array.isArray(value.columns) &&
  value.columns.every(isText) &&
  (value.piece === undefined || isOneOf(PIECE_KINDS, value.piece)) &&
  [value.both_ways, value.reply].every((is) => is === undefined || typeof is === "boolean") &&
  [value.number, value.new_number].every((is) => is === undefined || Number.isInteger(is));

const isAnswer = (value: unknown) => value === null || (isObject(value) && (isText(value.problem) || (Array.isArray(value.changes) && value.changes.every(isChange))));
const isOutcome = (value: unknown): value is Pick<DrawMessage, "answer" | "state" | "type" | "system"> => isObject(value) && (value.type === undefined || isOneOf(DIAGRAM_TYPES, value.type)) && (value.system === undefined || typeof value.system === "boolean") && isOneOf(["open", "used", "not-used", "undone"], value.state) && isAnswer(value.answer);
const isMessage = (value: unknown): value is DrawMessage => isObject(value) && isText(value.text) && value.text !== "" && isOutcome(value);
const isPlace = (value: unknown) => value === null || (Number.isInteger(value) && (value as number) >= 0);
/** The same, for what a line in the chat with the interviewer has under it. */
export const isDrawnHere = (value: unknown): value is DrawnHere => isOutcome(value) && isPlace((value as DrawnHere).drawing);
/** For a message whose answer never came, because the page closed or the drawing was removed. */
export const pageClosed = { problem: "This stopped before there was an answer. Say it again if you still want it." };

/** The chats in the order of the drawings. Leaves out whatever isn't a message, because anything can be in a browser's storage. */
export function readDrawChats(stored: string | null): DrawMessage[][] {
  try {
    const value: unknown = JSON.parse(stored || "[]");
    if (!Array.isArray(value)) return [];
    return value.map((chat) => (Array.isArray(chat) ? chat.filter(isMessage).slice(-MAX_KEPT_MESSAGES).map((message) => ({ ...message, answer: message.answer ?? pageClosed })) : []));
  } catch {
    return [];
  }
}

/** What to store, or null when nothing was said. */
export const writeDrawChats = (chats: DrawMessage[][]): string | null => (chats.some((chat) => chat.length > 0) ? JSON.stringify(chats.map((chat) => chat.slice(-MAX_KEPT_MESSAGES))) : null);
