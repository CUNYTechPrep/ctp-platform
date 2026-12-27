"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { meaningOf, putBack, type AskToDraw } from "@/components/homework/describe-drawing";
import type { KeptChat } from "@/components/homework/use-kept-chat";
import { MAX_EARLIER } from "@/lib/homework/design-limits";
import type { Diagram } from "@/lib/homework/diagram";
import { isTheirs, WILL_DRAW, type ChatLine, type DrawnHere } from "@/lib/homework/interview-state";
import { placesBetween } from "@/lib/homework/kept-chat";
import { drawChatKey, pageClosed } from "@/lib/homework/kept-draw-chat";

/** The drawings next to the chat, and how to change one. */
export type Desk = {
  drawings: Diagram[];
  /** Pieces of a system, and not only tables. */
  system: boolean;
  ask: AskToDraw;
  /** Puts in a whole drawing, and says what happened. */
  replace: (drawing: number, diagram: Diagram, said: string) => void;
};

export type ChatDrawing = Pick<Desk, "drawings" | "system"> & {
  /** Which one a message goes to, from 0. */
  at: number;
  setAt: (at: number) => void;
  busy: boolean;
  /** Their browser has a chat from when the drawing had one of its own. */
  hasOld: boolean;
  /** What to show under a reply. */
  shown: (line: ChatLine) => DrawnHere | null;
  /** Draws what they said, under the reply they got. */
  draw: (said: ChatLine[]) => Promise<void>;
  /** The same for a message that doesn't go to the interviewer. */
  only: (text: string) => Promise<void>;
  use: (line: ChatLine, next: Diagram) => void;
  drop: (line: ChatLine) => void;
  /** Null when there's nothing to take back under this line. */
  undo: (line: ChatLine) => (() => void) | null;
};

/** What a chat with the interviewer needs to draw too. What came of each message is kept with the line it's under. */
export function useChatDrawing(desk: Desk | null, { lines, kept, userId, itemId }: { lines: ChatLine[]; kept: KeptChat; userId: string; itemId: string }): ChatDrawing | null {
  const [picked, setAt] = useState(0);
  /** The line that waits for its drawing. */
  const [asking, setAsking] = useState<number | null>(null);
  /** The drawing before the last change that went in, and what it became. */
  const [last, setLast] = useState<{ position: number; drawing: number; before: Diagram; after: string } | null>(null);
  const [hasOld, setHasOld] = useState(false);
  useEffect(() => {
    try {
      setHasOld(localStorage.getItem(drawChatKey(userId, itemId, false)) !== null);
    } catch {
      // The browser keeps nothing.
    }
  }, [userId, itemId]);

  const set = (line: ChatLine, drawn: DrawnHere) => kept.add([{ ...line, drawn }], true);
  const closeOpen = () => kept.add(lines.flatMap((line) => (line.drawn?.state === "open" ? [{ ...line, drawn: { ...line.drawn, state: "not-used" as const } }] : [])), true);
  const count = desk?.drawings.length ?? 0;
  // Taking one away moves the ones after it, so what's still open could end up in another one.
  const before = useRef(count);
  const onFewer = useRef(() => {});
  useEffect(() => {
    onFewer.current = () => {
      closeOpen();
      setLast(null);
      setAt(0);
    };
  });
  useEffect(() => {
    if (count < before.current) onFewer.current();
    before.current = count;
  }, [count]);
  if (!desk) return null;
  const at = Math.min(picked, Math.max(count - 1, 0));

  async function draw(said: ChatLine[]) {
    const [theirs, reply] = [said.find(({ kind }) => isTheirs(kind)), said.at(-1)];
    if (!desk || !theirs || !reply) return;
    const earlier = lines.flatMap((line, index) => (line.drawn && line.drawn.drawing === at && lines[index - 1] ? [{ text: lines[index - 1]!.text, used: line.drawn.state === "used" }] : [])).slice(-MAX_EARLIER);
    // Only the newest one can go in, so an older one can't undo it by surprise.
    closeOpen();
    setAsking(reply.position);
    set(reply, { answer: null, state: "open", drawing: at });
    try {
      set(reply, { answer: await desk.ask(theirs.text, desk.drawings[at]!, earlier), state: "open", drawing: at });
    } finally {
      setAsking(null);
    }
  }

  return {
    drawings: desk.drawings,
    system: desk.system,
    at,
    setAt,
    busy: asking !== null,
    hasOld,
    shown: ({ position, drawn }) => (drawn ? { ...drawn, answer: drawn.answer ?? (position === asking ? null : pageClosed) } : null),
    draw,
    only: async (text) => {
      const [first, second] = placesBetween(lines);
      const said: ChatLine[] = [
        { position: first, kind: "MESSAGE", text, tier: null },
        { position: second, kind: "ANSWER", text: WILL_DRAW, tier: null },
      ];
      kept.add(said, kept.lines.length > 0);
      await draw(said);
    },
    use: (line, next) => {
      const { drawing } = line.drawn!;
      setLast({ position: line.position, drawing, before: desk.drawings[drawing]!, after: meaningOf(next) });
      desk.replace(drawing, next, "Your drawing is changed.");
      set(line, { ...line.drawn!, state: "used" });
    },
    drop: (line) => set(line, { ...line.drawn!, state: "not-used" }),
    undo: (line) => {
      const now = last && desk.drawings[last.drawing];
      // Once they change something by hand, undoing would take that away too.
      if (!now || last.position !== line.position || last.after !== meaningOf(now)) return null;
      return () => {
        desk.replace(last.drawing, putBack(last.before, now), "The last change is undone.");
        setLast(null);
        set(line, { ...line.drawn!, state: "undone" });
      };
    },
  };
}

/** The drawings of an answer, for the chat next to them. The editor hands over how to change one. */
export function useDesk(first: Diagram[]) {
  const [drawings, setDrawings] = useState<Diagram[]>(first.length > 0 ? first : [{ nodes: [], edges: [] }]);
  const replace = useRef<Desk["replace"] | null>(null);
  return { drawings, setDrawings, editor: replace, replace: useCallback<Desk["replace"]>((...what) => replace.current?.(...what), []) };
}
