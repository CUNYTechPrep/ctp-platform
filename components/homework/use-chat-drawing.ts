"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { meaningOf, putBack, type AskToDraw } from "@/components/homework/describe-drawing";
import type { KeptChat } from "@/components/homework/use-kept-chat";
import { MAX_EARLIER } from "@/lib/homework/design-limits";
import type { Diagram } from "@/lib/homework/diagram";
import { typeOf, type DiagramType } from "@/lib/homework/diagram-types";
import { isTheirs, WILL_DRAW, type ChatLine, type DrawnHere } from "@/lib/homework/interview-state";
import { movedSeen, placesBetween } from "@/lib/homework/kept-chat";
import { drawChatKey, pageClosed } from "@/lib/homework/kept-draw-chat";
import { moveSeen, type SeenWork } from "@/lib/homework/work-changes";

/** One of their drawings. `key` stays the same while the page is open, also when an earlier one is removed. */
export type DeskDrawing = { key: number; title: string; diagram: Diagram };

/** The drawings next to the chat, and how to change one. */
export type Desk = {
  drawings: DeskDrawing[];
  /** The one whose tab is open, by its key. */
  open: number;
  setOpen: (key: number) => void;
  /** The exercise's own type. */
  type: DiagramType;
  ask: AskToDraw;
  /** Puts in a whole drawing, and says what happened. */
  replace: (key: number, diagram: Diagram, said: string) => void;
};

/** Like "Diagram 2: Orders", or "your diagram" when it's the only one. */
export const drawingName = (drawings: readonly { title: string }[], at: number) => (drawings.length === 1 ? "your diagram" : `Diagram ${at + 1}${drawings[at]?.title.trim() ? `: ${drawings[at]!.title.trim()}` : ""}`);

export type ChatDrawing = Pick<Desk, "drawings" | "type"> & {
  /** Which one is open, from 0. */
  at: number;
  busy: boolean;
  /** Their browser has a chat from when the drawing had one of its own. */
  hasOld: boolean;
  /** To call when a message goes out. Says which one is open, from 1, and remembers what the numbers mean until the answer is here. */
  sending: () => number;
  /** What the interviewer saw when the message went out, with each drawing where it is now. */
  sinceSent: (seen: SeenWork) => SeenWork;
  /** What to show under a reply. */
  shown: (line: ChatLine) => DrawnHere | null;
  /** Draws what they said, under the reply they got. `diagram` counts from 1, as it was when the message went out. */
  draw: (said: ChatLine[], diagram: number) => Promise<void>;
  /** The same for a message that doesn't go to the interviewer. It goes in the open one. */
  only: (text: string) => Promise<void>;
  use: (line: ChatLine, next: Diagram) => void;
  drop: (line: ChatLine) => void;
  /** Null when there's nothing to take back under this line. */
  undo: (line: ChatLine) => (() => void) | null;
};

/** What a chat with the interviewer needs to draw too. What came of each message is kept with the line it's under. */
export function useChatDrawing(desk: Desk | null, { lines, kept, userId, itemId }: { lines: ChatLine[]; kept: KeptChat; userId: string; itemId: string }): ChatDrawing | null {
  /** The line that waits for its drawing. */
  const [asking, setAsking] = useState<number | null>(null);
  /** For each drawing by its key: how it was before the last change that went in, and what it became. */
  const [last, setLast] = useState<ReadonlyMap<number, { position: number; before: Diagram; after: string }>>(new Map());
  const [hasOld, setHasOld] = useState(false);
  useEffect(() => {
    try {
      setHasOld(localStorage.getItem(drawChatKey(userId, itemId, false)) !== null);
    } catch {
      // The browser keeps nothing.
    }
  }, [userId, itemId]);

  const keys = desk?.drawings.map(({ key }) => key) ?? [];
  const newestKeys = useRef(keys);
  const sentKeys = useRef(keys);
  const set = (line: ChatLine, drawn: DrawnHere) => kept.add([{ ...line, drawn }], true);
  // The lines say which drawing by its place, like the saved answer does. So they move along when one is removed or put back.
  const onKeys = useRef((_before: number[]) => {});
  /** What the chat had about a removed one, by its key, for when they put it back. */
  const removed = useRef(new Map<number, { drawn: ChatLine[]; seen: { position: number; index: number }[] }>());
  useEffect(() => {
    onKeys.current = (before) => {
      before.forEach((key, place) => {
        if (keys.includes(key)) return;
        const seen = kept.lines.map(({ position, seen }) => ({ position, index: seen?.diagrams.findIndex(({ at }) => at === place) ?? -1 }));
        removed.current.set(key, { drawn: lines.filter(({ drawn }) => drawn?.drawing === place), seen: seen.filter(({ index }) => index !== -1) });
      });
      const back = keys.flatMap((key, at) => {
        const was = removed.current.get(key);
        removed.current.delete(key);
        return was ? [{ ...was, at }] : [];
      });
      const moved = lines.flatMap((line) => {
        if (!line.drawn || line.drawn.drawing === null) return [];
        const at = keys.indexOf(before[line.drawn.drawing] ?? -1);
        if (at === line.drawn.drawing) return [];
        return [{ ...line, drawn: { ...line.drawn, drawing: at === -1 ? null : at, state: at === -1 && line.drawn.state === "open" ? ("not-used" as const) : line.drawn.state } }];
      });
      // The same for what the interviewer saw last. A line can't be in both, because this is on theirs and a drawing is on a reply.
      const seen = movedSeen(kept.lines, (place) => (keys.includes(before[place] ?? -1) ? keys.indexOf(before[place]!) : null)).map((line) => {
        const at = (index: number) => back.find((one) => one.seen.some((was) => was.position === line.position && was.index === index))?.at;
        return { ...line, seen: { ...line.seen!, diagrams: line.seen!.diagrams.map((one, index) => ({ ...one, at: at(index) ?? one.at })) } };
      });
      const again = back.flatMap(({ at, drawn }) =>
        lines.flatMap((line) => {
          const was = drawn.find(({ position }) => position === line.position)?.drawn;
          return was && line.drawn ? [{ ...line, drawn: { ...line.drawn, drawing: at, state: was.state } }] : [];
        }),
      );
      if (moved.length + seen.length + again.length > 0) kept.add([...moved, ...seen, ...again], true);
    };
  });
  const cleared = kept.lines.length === 0;
  useEffect(() => {
    // New lines get the same places again, so what was kept about the old ones would end up under them.
    if (cleared) removed.current.clear();
  }, [cleared]);
  const allKeys = keys.join(" ");
  useEffect(() => {
    const before = newestKeys.current;
    newestKeys.current = allKeys === "" ? [] : allKeys.split(" ").map(Number);
    if (before.some((key, at) => newestKeys.current[at] !== key) || newestKeys.current.some((key) => removed.current.has(key))) onKeys.current(before);
  }, [allKeys]);
  if (!desk) return null;
  const at = Math.max(keys.indexOf(desk.open), 0);
  const placeOf = (key: number) => (newestKeys.current.includes(key) ? newestKeys.current.indexOf(key) : null);

  async function drawIn(key: number, said: ChatLine[]) {
    const [theirs, reply] = [said.find(({ kind }) => isTheirs(kind)), said.at(-1)];
    const place = placeOf(key);
    if (!desk || !theirs || !reply || place === null) return;
    desk.setOpen(key);
    const here = lines.flatMap((line, index) => (line.drawn?.drawing === place ? [{ line, text: lines[index - 1]?.text ?? "" }] : []));
    const earlier = here.map(({ line, text }) => ({ text, used: line.drawn!.state === "used" })).filter(({ text }) => text !== "").slice(-MAX_EARLIER);
    // In each drawing only the newest one can go in, so an older one can't undo it by surprise.
    kept.add(here.flatMap(({ line }) => (line.drawn!.state === "open" ? [{ ...line, drawn: { ...line.drawn!, state: "not-used" as const } }] : [])), true);
    setAsking(reply.position);
    const type = typeOf(desk.drawings[place]!.diagram, desk.type);
    set(reply, { answer: null, state: "open", drawing: place, type });
    try {
      const answer = await desk.ask(theirs.text, desk.drawings[place]!.diagram, earlier);
      // They may have removed it meanwhile.
      const now = placeOf(key);
      set(reply, { answer, state: now === null ? "not-used" : "open", drawing: now, type });
    } finally {
      setAsking(null);
    }
  }
  const keyOf = (line: ChatLine) => (line.drawn && line.drawn.drawing !== null ? keys[line.drawn.drawing] : undefined);

  return {
    drawings: desk.drawings,
    type: desk.type,
    at,
    busy: asking !== null,
    hasOld,
    sending: () => {
      sentKeys.current = keys;
      return at + 1;
    },
    sinceSent: (seen) => moveSeen(seen, (place) => placeOf(sentKeys.current[place] ?? -1)),
    shown: ({ position, drawn }) => (drawn ? { ...drawn, answer: drawn.answer ?? (position === asking ? null : pageClosed) } : null),
    draw: (said, diagram) => drawIn(sentKeys.current[diagram - 1] ?? desk.open, said),
    only: async (text) => {
      const [first, second] = placesBetween(lines);
      const said: ChatLine[] = [
        { position: first, kind: "MESSAGE", text, tier: null },
        { position: second, kind: "ANSWER", text: WILL_DRAW, tier: null },
      ];
      kept.add(said, kept.lines.length > 0);
      await drawIn(keys[at]!, said);
    },
    use: (line, next) => {
      const key = keyOf(line);
      const now = desk.drawings.find((one) => one.key === key);
      if (key === undefined || !now) return;
      setLast(new Map(last).set(key, { position: line.position, before: now.diagram, after: meaningOf(next) }));
      desk.setOpen(key);
      desk.replace(key, next, "Your drawing is changed.");
      set(line, { ...line.drawn!, state: "used" });
    },
    drop: (line) => set(line, { ...line.drawn!, state: "not-used" }),
    undo: (line) => {
      const key = keyOf(line);
      const [now, change] = [desk.drawings.find((one) => one.key === key), last.get(key ?? -1)];
      // Once they change something by hand, undoing would take that away too.
      if (key === undefined || !now || !change || change.position !== line.position || change.after !== meaningOf(now.diagram)) return null;
      return () => {
        desk.setOpen(key);
        desk.replace(key, putBack(change.before, now.diagram), "The last change is undone.");
        setLast(new Map([...last].filter(([one]) => one !== key)));
        set(line, { ...line.drawn!, state: "undone" });
      };
    },
  };
}

/** The drawings of an answer and which one is open, for the editor and the chat next to it. The editor hands over how to change one. */
export function useDesk(first: { title: string; diagram: Diagram }[], type: DiagramType = "tables") {
  const [drawings, setDrawings] = useState<DeskDrawing[]>(() => (first.length > 0 ? first : [{ title: "", diagram: { type, nodes: [], edges: [] } }]).map(({ title, diagram }, key) => ({ key, title, diagram })));
  const [open, setOpen] = useState(0);
  const editor = useRef<Desk["replace"] | null>(null);
  return { type, drawings, setDrawings, open, setOpen, editor, replace: useCallback<Desk["replace"]>((...what) => editor.current?.(...what), []) };
}
