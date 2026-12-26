"use client";

import { useMemo, useSyncExternalStore } from "react";

import type { ChatLine } from "@/lib/homework/interview-state";
import { chatKey, mergeChat, readChat } from "@/lib/homework/kept-chat";
import { setBeforeSessions } from "@/lib/homework/kept-sessions";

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
    if (chat) setBeforeSessions(localStorage, key, chat);
    else localStorage.removeItem(key);
    refused.delete(key);
  } catch {
    refused.set(key, chat);
  }
  for (const listener of listeners) listener();
}

/** Another tab wrote something. If it cleared a chat, the copy here goes too. */
function onStorage({ key, newValue }: StorageEvent) {
  if (key === null) refused.clear();
  else if (newValue === null) refused.delete(key);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export type KeptChat = {
  lines: ChatLine[];
  /** False on the server and for the first moment, when the browser hasn't been asked yet. */
  ready: boolean;
  /** False when the browser refused, so the chat goes when the page closes. */
  stays: boolean;
  /** `hadChat` says whether there was one when they asked. If it's gone by now, they cleared it in another tab, and it stays cleared. */
  add: (said: ChatLine[], hadChat: boolean) => void;
  clear: () => void;
};

/** A fellow's chat on one problem, kept in this browser and nowhere else. */
export function useKeptChat(userId: string, itemId: string, looking = false): KeptChat {
  const key = chatKey(userId, itemId, looking);
  const stored = useSyncExternalStore(subscribe, () => read(key), () => null);
  const lines = useMemo(() => readChat(stored), [stored]);
  return {
    lines,
    ready: stored !== null,
    stays: !refused.has(key),
    // Read again, because another tab may have added to it.
    add: (said, hadChat) => {
      const now = read(key);
      if (now || !hadChat) write(key, JSON.stringify(mergeChat(readChat(now), said)));
    },
    clear: () => write(key, ""),
  };
}
