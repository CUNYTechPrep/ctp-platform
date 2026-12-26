"use client";

import { useMemo, useState } from "react";

import { useKeptChat, type KeptChat } from "@/components/homework/use-kept-chat";
import type { ChatLine, Interview, Say, TestsRun } from "@/lib/homework/interview-state";
import { mergeChat } from "@/lib/homework/kept-chat";

/** What the server answered, or null when it couldn't be reached. */
export type Post = (path: string, body?: unknown) => Promise<{ status: number; data: unknown } | null>;

const NO_ANSWER = "The platform can't be reached right now. Try again in a moment.";
const NOT_SAVED = "Your work isn't saved yet, and the interviewer reads what's saved. Try again in a moment.";

/** What the page asks for. How the tests went is added here. */
export type Press = Exclude<Say, { action: "done" }> | { action: "done" };

export type Talk = {
  interview: Interview;
  /** What this browser has kept, with their hints from the platform. */
  lines: ChatLine[];
  /** The copy in this browser, which is the only one. */
  kept: KeptChat;
  sending: boolean;
  /** Why the last try didn't work. */
  problem: string | null;
  /** Where to get help, when they wrote that they may be in danger. */
  help: string | null;
  /** True when it went through. */
  say: (what: Press) => Promise<boolean>;
};

/**
 * The chat without its looks. `beforeSend` saves their work first, because the
 * interviewer reads what's saved. `onReply` gets each new reply, for example to
 * read it out loud.
 */
export function useInterview({ looking, itemId, userId, first, post, beforeSend, tests, onAnswered, onReply }: { /** A TA or an instructor. Their chat is another one than a chat they had as a fellow. */ looking?: boolean; itemId: string; userId: string; first: Interview; post: Post; beforeSend: () => Promise<boolean>; /** How the tests went for the code they have now. */ tests?: () => TestsRun | null; onAnswered?: () => void; onReply?: (reply: ChatLine) => void }): Talk {
  const [talked, setInterview] = useState(first);
  // `first` is new when the page reads the server again, so it can close a chat that was open.
  const interview = first.closed && !talked.closed ? { ...talked, closed: true } : talked;
  const kept = useKeptChat(userId, itemId, looking);
  const lines = useMemo(() => mergeChat(kept.lines, interview.hints), [kept.lines, interview.hints]);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [help, setHelp] = useState<string | null>(null);

  async function say(what: Press): Promise<boolean> {
    if (sending) return false;
    setSending(true);
    setProblem(null);
    try {
      if (!(await beforeSend())) {
        setProblem(NOT_SAVED);
        return false;
      }
      const toClaude = interview.out !== "off";
      // Haiku reads what was said so far, and only this browser has it. A hint doesn't need it.
      const soFar = toClaude && what.action !== "stuck" ? kept.lines.map(({ position, text }) => ({ position, text })) : [];
      const hadChat = kept.lines.length > 0;
      const answer = await post(`/api/homework/items/${encodeURIComponent(itemId)}/chat`, { ...what, ...(what.action === "done" ? { tests: tests?.() ?? null, next: interview.next } : {}), openedBy: userId, toClaude, kept: soFar });
      const data = (answer?.data ?? {}) as { interview?: Interview; said?: ChatLine[]; help?: string; message?: string };
      if (data.interview) {
        setInterview(data.interview);
        onAnswered?.();
      }
      if (answer?.status !== 200 || !data.interview) {
        setProblem(data.message ?? NO_ANSWER);
        return false;
      }
      setHelp(data.help ?? null);
      if (data.said?.length) kept.add(data.said, hadChat);
      const reply = data.said?.at(-1);
      if (reply) onReply?.(reply);
      return true;
    } finally {
      setSending(false);
    }
  }

  return { interview, lines, kept, sending, problem, help, say };
}
