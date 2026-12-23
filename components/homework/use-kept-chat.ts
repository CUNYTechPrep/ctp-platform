"use client";

import { useMemo, useSyncExternalStore } from "react";

import type { ChatLine } from "@/lib/homework/interview-state";
import { chatKey, mergeChat, readChat } from "@/lib/homework/kept-chat";

/** Chats the browser refused to keep, for example because its storage is full or turned off. They're here until the page closes. */
const refused = new Map<string, string>();
const listeners = new Set<() => void>();

function read(key: string): string {
  const here = refused.get(key);
  if (here !== undefined) return here;
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function write(key: string, chat: string) {
  try {
    if (chat) localStorage.setItem(key, chat);
    else localStorage.removeItem(key);
    refused.delete(key);
  } catch {
    refused.set(key, chat);
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab wrote something.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export type KeptChat = {
  lines: ChatLine[];
  /** False on the server and for the first moment, when the browser hasn't been asked yet. */
  ready: boolean;
  /** False when the browser refused, so the chat goes when the page closes. */
  stays: boolean;
  add: (said: ChatLine[]) => void;
  clear: () => void;
};

/** A fellow's chat on one problem, kept in this browser and nowhere else. */
export function useKeptChat(userId: string, itemId: string): KeptChat {
  const key = chatKey(userId, itemId);
  const stored = useSyncExternalStore(subscribe, () => read(key), () => null);
  const lines = useMemo(() => readChat(stored), [stored]);
  return {
    lines,
    ready: stored !== null,
    stays: !refused.has(key),
    // Read again, because another tab may have added to it.
    add: (said) => write(key, JSON.stringify(mergeChat(readChat(read(key)), said))),
    clear: () => write(key, ""),
  };
}
