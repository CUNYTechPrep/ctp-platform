"use client";

import { useMemo, useSyncExternalStore } from "react";

import { keptPairs, readChats, readSessions, type KeptChatLog, type LogHomework } from "@/lib/homework/agent-logs";
import type { Session } from "@/lib/homework/kept-sessions";

const BLOCKED = "blocked";

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}

function look(userId: string): string {
  try {
    return JSON.stringify(keptPairs(localStorage, userId));
  } catch {
    return BLOCKED;
  }
}

export type KeptLogs = { /** "blocked" when the browser doesn't let us look. */ is: "looking" | "blocked" | "ready"; /** The newest week first. */ chats: KeptChatLog[]; /** The newest first. */ sessions: Session[] };

/** The chats and sessions this browser keeps for one account. They're read here and sent nowhere. */
export function useKeptLogs(userId: string, homework: LogHomework[]): KeptLogs {
  // Null on the server and for the first moment, when the browser hasn't been asked yet.
  const stored = useSyncExternalStore(subscribe, () => look(userId), () => null);
  return useMemo(() => {
    if (stored === null || stored === BLOCKED) return { is: stored === null ? "looking" : "blocked", chats: [], sessions: [] };
    const pairs = JSON.parse(stored) as [string, string][];
    const place = ({ itemId }: KeptChatLog) => homework.findIndex((item) => item.itemId === itemId);
    const week = (log: KeptChatLog) => homework[place(log)]?.week ?? 0;
    // What they can't open anymore goes last.
    return { is: "ready", chats: readChats(pairs, userId).sort((a, b) => week(b) - week(a) || place(a) - place(b)), sessions: readSessions(pairs, userId, new Date()) };
  }, [stored, userId, homework]);
}
