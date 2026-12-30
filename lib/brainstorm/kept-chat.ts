// Someone's own chat in Brainstorm, the way their browser keeps it: what was said, the drafts, and what's typed and not sent. It never goes to
// the platform by itself, and signing out deletes it (forget-chats.ts). No server code, so the page can use it.

import { z } from "zod";

import { KEEP_DAYS } from "../homework/kept-work";
import { soundsLikeTrouble } from "../homework/reply-rules";
import { chatKeys, CHATS, type Store } from "./forget-chats";
import { MAX_DONE, MAX_DRAFTS, MAX_MESSAGE, MAX_TITLE, type DraftIssue, type Said } from "./shapes";

/** For each account and team, so nobody else who signs in on this computer is shown it. */
export const chatKey = (userId: string, teamId: string) => `${CHATS}${userId}:${teamId}`;
/** The characters of all messages together. A browser has room for a few million, and homework that isn't saved needs some of it. */
export const MAX_CHAT = 200_000;

/** A draft on the page. `used` is on GitHub's form or copied. */
export type OnPage = DraftIssue & { id: number; used: boolean };
/** `form` is a draft that someone is writing or changing. */
export type Chat = { messages: Said[]; /** Older ones didn't fit anymore. */ cut: boolean; drafts: OnPage[]; text: string; form: { id: number | "new"; draft: DraftIssue } | null };
export const NO_CHAT: Chat = { messages: [], cut: false, drafts: [], text: "", form: null };

const words = (max: number) => z.string().max(max);
const url = z.url({ protocol: /^https$/ }).max(500);
const issue = z.strictObject({ key: words(200), number: z.number().int(), title: words(1_000), url, team: words(200).nullable(), open: z.boolean() });
const draft = { title: words(MAX_TITLE), done: words(MAX_DONE), week: z.number().int().nullable(), labels: z.array(words(200)).max(50), blockedBy: z.array(issue).max(200) };
const id = z.number().int().positive();
const keptSchema = z.strictObject({
  at: z.iso.datetime(),
  messages: z.array(z.strictObject({ fromAi: z.boolean(), text: z.string().min(1) })),
  cut: z.boolean(),
  drafts: z.array(z.strictObject({ ...draft, id, used: z.boolean() })).max(MAX_DRAFTS),
  text: words(MAX_MESSAGE),
  form: z.strictObject({ id: z.union([id, z.literal("new")]), draft: z.strictObject(draft) }).nullable(),
});

/** Null for whatever isn't one, and for what's too old, because it may be a shared computer. */
function read(stored: string | null, now: Date): Chat | null {
  try {
    const kept = keptSchema.safeParse(JSON.parse(stored ?? "null")).data;
    if (!kept || now.getTime() - Date.parse(kept.at) > KEEP_DAYS * 24 * 60 * 60 * 1_000) return null;
    const { at: _at, ...chat } = kept;
    return chat;
  } catch {
    return null;
  }
}

export const isEmpty = ({ messages, drafts, text, form }: Chat) => messages.length === 0 && drafts.length === 0 && text === "" && form === null;

/** Without the oldest messages that don't fit. */
export function fitting(messages: Said[], max = MAX_CHAT): Said[] {
  let [left, from] = [max, messages.length];
  while (from > 0 && (left -= messages[from - 1]!.text.length) >= 0) from--;
  return messages.slice(from);
}

/** One account's chat with one team, in this browser. A browser can refuse to keep it, and then it's only on the page. */
export function chatKeeper(key: string, store: () => Store = () => localStorage, clock = () => new Date()) {
  return {
    /** Also deletes the chats that are too old, whoever's they are. */
    read(): Chat {
      try {
        for (const one of chatKeys(store())) if (!read(store().getItem(one), clock())) store().removeItem(one);
        return read(store().getItem(key), clock()) ?? NO_CHAT;
      } catch {
        return NO_CHAT;
      }
    },
    /** Whether it's kept. */
    keep(chat: Chat): boolean {
      try {
        // What may be a cry for help isn't left on a computer. The page shows where to get it once it's sent.
        const kept = { ...chat, text: soundsLikeTrouble(chat.text) ? "" : chat.text };
        if (isEmpty(kept)) store().removeItem(key);
        else store().setItem(key, JSON.stringify({ ...kept, at: clock().toISOString() }));
        return true;
      } catch {
        return false;
      }
    },
  };
}
