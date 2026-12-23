"use client";

import { useState } from "react";

import type { ChatLine, Interview, Say } from "@/lib/homework/interview-state";

/** What the server answered, or null when it couldn't be reached. */
export type Post = (path: string, body?: unknown) => Promise<{ status: number; data: unknown } | null>;

const NO_ANSWER = "The platform can't be reached right now. Try again in a moment.";
const NOT_SAVED = "Your work isn't saved yet, and the interviewer reads what's saved. Try again in a moment.";

export type Talk = {
  interview: Interview;
  sending: boolean;
  /** Why the last try didn't work. */
  problem: string | null;
  /** Where to get help, when they wrote that they may be in danger. */
  help: string | null;
  /** True when it went through. */
  say: (what: Say) => Promise<boolean>;
};

/**
 * The chat without its looks. `beforeSend` saves their work first, because the
 * interviewer reads what's saved. `onReply` gets each new reply, for example to
 * read it out loud.
 */
export function useInterview({ itemId, userId, first, post, beforeSend, onAnswered, onReply }: { itemId: string; userId: string; first: Interview; post: Post; beforeSend: () => Promise<boolean>; onAnswered?: () => void; onReply?: (reply: ChatLine) => void }): Talk {
  const [talked, setInterview] = useState(first);
  // `first` is new when the page reads the server again, so it can close a chat that was open.
  const interview = first.closed && !talked.closed ? { ...talked, closed: true } : talked;
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [help, setHelp] = useState<string | null>(null);

  async function say(what: Say): Promise<boolean> {
    if (sending) return false;
    setSending(true);
    setProblem(null);
    try {
      if (!(await beforeSend())) {
        setProblem(NOT_SAVED);
        return false;
      }
      const answer = await post(`/api/homework/items/${encodeURIComponent(itemId)}/chat`, { ...what, openedBy: userId, toClaude: interview.out !== "off" });
      const data = (answer?.data ?? {}) as { interview?: Interview; help?: string; message?: string };
      if (data.interview) {
        setInterview(data.interview);
        onAnswered?.();
      }
      if (answer?.status !== 200 || !data.interview) {
        setProblem(data.message ?? NO_ANSWER);
        return false;
      }
      setHelp(data.help ?? null);
      const reply = data.interview.lines.at(-1);
      if (reply && reply.position > (interview.lines.at(-1)?.position ?? 0)) onReply?.(reply);
      return true;
    } finally {
      setSending(false);
    }
  }

  return { interview, sending, problem, help, say };
}
