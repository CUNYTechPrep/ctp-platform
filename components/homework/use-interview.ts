"use client";

import { useMemo, useState } from "react";

import { useKeptChat, type KeptChat } from "@/components/homework/use-kept-chat";
import type { ChatLine, Interview, Say } from "@/lib/homework/interview-state";
import { lastSeen, mergeChat, notPutIn, withSeen } from "@/lib/homework/kept-chat";
import type { TestRun } from "@/lib/homework/test-run";
import { seeWork, workChanges, type SeenWork, type WorkOnPage } from "@/lib/homework/work-changes";

/** What the server answered, or null when it couldn't be reached. */
export type Post = (path: string, body?: unknown) => Promise<{ status: number; data: unknown } | null>;

const NO_ANSWER = "The platform can't be reached right now. Try again in a moment.";
const NOT_SAVED = "Your work isn't saved yet, and the interviewer reads what's saved. Try again in a moment.";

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
  say: (what: Say) => Promise<boolean>;
};

/**
 * The chat without its looks. `beforeSend` saves their work first, because the
 * interviewer reads what's saved. `onReply` gets each new reply, for example to
 * read it out loud.
 */
export function useInterview({ looking, itemId, userId, first, post, beforeSend, onAnswered, onReply, onDraw, openDiagram, sinceSent, work, testRun }: { /** A TA or an instructor. Their chat is another one than a chat they had as a fellow. */ looking?: boolean; itemId: string; userId: string; first: Interview; post: Post; beforeSend: () => Promise<boolean>; onAnswered?: () => void; onReply?: (reply: ChatLine) => void; /** Their message has something to draw. Gets their line and the reply, and in which diagram, from 1. */ onDraw?: (said: ChatLine[], diagram: number) => void; /** Called when they send. Which diagram is open then, from 1. */ openDiagram?: () => number; /** What the interviewer saw, with the diagrams where they are now. They can remove one while it answers. */ sinceSent?: (seen: SeenWork) => SeenWork; /** Their work as it is on the page. The interviewer hears what changed in it since their last line. */ work?: () => WorkOnPage; /** How the tests went for the code they have now, or null when they haven't run on it. */ testRun?: () => TestRun | null }): Talk {
  const [talked, setInterview] = useState(first);
  // `first` is new when the page reads the server again, so it can close a chat that was open.
  const interview = first.closed && !talked.closed ? { ...talked, closed: true } : talked;
  const kept = useKeptChat(userId, itemId, looking);
  const lines = useMemo(() => mergeChat(kept.lines, interview.hints), [kept.lines, interview.hints]);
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
      const seen = work ? seeWork(work()) : null;
      const before = lastSeen(kept.lines);
      const changed = seen && before ? workChanges(before, seen) : [];
      const open = openDiagram?.();
      const toClaude = interview.out !== "off";
      const run = toClaude && what.action !== "stuck" ? testRun?.() : null;
      // Haiku reads what was said so far, and only this browser has it. A hint doesn't need it.
      const soFar = toClaude && what.action !== "stuck" ? kept.lines.filter(({ position }) => Number.isInteger(position)).map(({ position, text, changed: then }) => ({ position, text, ...(then ? { changed: then } : {}) })) : [];
      const waiting = notPutIn(lines);
      const hadChat = kept.lines.length > 0;
      const answer = await post(`/api/homework/items/${encodeURIComponent(itemId)}/chat`, { ...what, ...(what.action === "message" && waiting.length > 0 ? { notPutIn: waiting } : {}), ...(what.action === "message" && open !== undefined ? { openDiagram: open } : {}), ...(changed.length > 0 ? { changed } : {}), ...(run ? { testRun: run } : {}), openedBy: userId, toClaude, kept: soFar });
      const data = (answer?.data ?? {}) as { interview?: Interview; said?: ChatLine[]; draw?: boolean; diagram?: number | null; help?: string; message?: string };
      if (data.interview) {
        setInterview(data.interview);
        onAnswered?.();
      }
      if (answer?.status !== 200 || !data.interview) {
        setProblem(data.message ?? NO_ANSWER);
        return false;
      }
      setHelp(data.help ?? null);
      if (data.said?.length) kept.add(seen ? withSeen(kept.lines, data.said, sinceSent?.(seen) ?? seen, changed) : data.said, hadChat);
      const reply = data.said?.at(-1);
      if (reply) onReply?.(reply);
      if (data.draw && data.said) onDraw?.(data.said, data.diagram ?? 1);
      return true;
    } finally {
      setSending(false);
    }
  }

  return { interview, lines, kept, sending, problem, help, say };
}
