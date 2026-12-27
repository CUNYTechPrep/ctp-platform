"use client";

import { Download, Send, Undo2, WandSparkles } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { ClearChat } from "@/components/homework/clear-chat";
import { DiagramView } from "@/components/homework/diagram-view";
import { saveText } from "@/components/homework/save-text";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { drawingChatFile } from "@/lib/homework/chat-file";
import type { Drawn, Earlier } from "@/lib/homework/describe-drawing";
import { MAX_DESCRIPTION_CHARS, MAX_EARLIER } from "@/lib/homework/design-limits";
import type { Diagram } from "@/lib/homework/diagram";
import type { DiagramType } from "@/lib/homework/diagram-types";
import { fromFlow, toFlowEdge } from "@/lib/homework/diagram-flow";
import { DONE, drawWords, LEFT_OUT, messageType, noChanges, replyLines, type DrawWords } from "@/lib/homework/draw-replies";
import type { DrawMessage, KeptDrawChat } from "@/lib/homework/kept-draw-chat";
import { applyChanges, changeToText } from "@/lib/homework/table-changes";

/** Asks for the changes a message makes to a drawing. `problem` says why there are none. */
export type AskToDraw = (text: string, diagram: Diagram, earlier: Earlier[]) => Promise<Drawn | { problem: string }>;

/** What a drawing says, as the editor hands it back. Moving a table around changes nothing here. */
export const meaningOf = (diagram: Diagram) => {
  if (diagram.type === "sequence") return JSON.stringify([diagram.nodes.map(({ id, data }) => [id, data]), diagram.edges]);
  // Not through toFlow, which finds every arrow's way around the pieces. This runs on each key they press.
  const { nodes, edges } = fromFlow(diagram.nodes, diagram.edges.map(toFlowEdge));
  return JSON.stringify([nodes.map(({ id, data }) => [id, data]), edges]);
};

/** The drawing from before, with what they moved since then where they put it. */
export function putBack(before: Diagram, now: Diagram): Diagram {
  const places = new Map(now.nodes.map((node) => [node.id, node.position]));
  return { ...before, nodes: before.nodes.map((node) => ({ ...node, position: places.get(node.id) ?? node.position })) };
}

/** What came back for a message: the changes, how it would look, and the buttons. */
export function DrawnChanges({ answer, state, words, diagram, onUse, onDrop, onUndo }: Pick<DrawMessage, "answer" | "state"> & { words: DrawWords; /** The drawing now. */ diagram: Diagram; onUse: (next: Diagram) => void; onDrop: () => void; /** Null when this one can't be undone. */ onUndo: (() => void) | null }) {
  if (answer === null) return <p>Drawing…</p>;
  if ("problem" in answer) return <p>{answer.problem}</p>;
  const { changes, leftOut, cantDraw } = answer;
  if (changes.length === 0) return <p>{noChanges(answer, words)}</p>;
  const next = state === "open" ? applyChanges(diagram, changes) : null;
  return (
    <>
      <ul className="grid list-disc gap-1 pl-5">
        {changes.map((change, index) => (
          <li key={index}>{changeToText(change)}</li>
        ))}
      </ul>
      {(cantDraw || leftOut) && <p className="text-sm">{cantDraw ? words.cantDraw : LEFT_OUT}</p>}
      {next ? (
        <>
          <DiagramView diagram={next} caption="How it would look" className="h-44" />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => onUse(next)}>
              Use this
            </Button>
            <Button type="button" size="sm" variant="outline" className="text-foreground" onClick={onDrop}>
              Don&apos;t use it
            </Button>
          </div>
        </>
      ) : (
        state !== "open" && <p className="text-sm font-semibold">{DONE[state]}</p>
      )}
      {onUndo && (
        <Button type="button" size="sm" variant="outline" className="w-fit text-foreground" onClick={onUndo}>
          <Undo2 aria-hidden="true" /> Undo
        </Button>
      )}
    </>
  );
}

const BUBBLE = "mr-auto grid w-full gap-2 rounded-lg bg-accent p-3 text-accent-foreground";

/** A chat beside the drawing: say what to draw, see it, and then put it in. `kept` is where their browser keeps it. Without one, it goes when they leave the page. */
export function DescribeDrawing({ title, type = "tables", diagram, kept, onAsk, onReplace }: { /** For the file they can download. */ title: string; type?: DiagramType; diagram: Diagram; kept?: KeptDrawChat; onAsk: AskToDraw; /** Puts in a whole drawing, and says what happened. */ onReplace: (diagram: Diagram, said: string) => void }) {
  const id = useId();
  const words = drawWords(type);
  const [text, setText] = useState("");
  const [messages, setMessages] = useState<DrawMessage[]>([]);
  /** Null until the browser has been asked for what it kept. */
  const [stays, setStays] = useState<boolean | null>(null);
  const place = useRef(kept);
  /** The drawing before the last change that went in, and what it became. */
  const [undo, setUndo] = useState<{ before: Diagram; after: string } | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const last = messages.at(-1);
  const busy = last?.answer === null;
  const lastUsed = messages.map(({ state }) => state).lastIndexOf("used");
  // Once they change something by hand, undoing would take that away too.
  const canUndo = undo !== null && undo.after === meaningOf(diagram);

  useEffect(() => {
    place.current = kept;
  }, [kept]);

  // After the page has loaded, because the server doesn't have it.
  useEffect(() => {
    const before = place.current?.read() ?? [];
    if (before.length > 0) setMessages(before);
    setStays(place.current !== undefined);
  }, []);

  useEffect(() => {
    if (stays !== null && place.current) setStays(place.current.write(messages));
  }, [messages, stays]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);

  const mark = (at: number, change: Partial<DrawMessage>) => setMessages((all) => all.map((message, index) => (index === at ? { ...message, ...change } : message)));

  async function send() {
    const said = text.trim();
    if (!said || busy) return;
    const at = messages.length;
    const earlier = messages.slice(-MAX_EARLIER).map((message) => ({ text: message.text, used: message.state === "used" }));
    // Only the newest one can go in, so an older one can't undo it by surprise.
    setMessages((all) => [...all.map((message) => (message.state === "open" ? { ...message, state: "not-used" as const } : message)), { text: said, answer: null, state: "open", type }]);
    setText("");
    mark(at, { answer: await onAsk(said, diagram, earlier) });
  }

  function onKeyDown(event: KeyboardEvent) {
    // While an accent or a character is being put together, Enter belongs to that.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void send();
  }

  function put(at: number, next: Diagram) {
    setUndo({ before: diagram, after: meaningOf(next) });
    onReplace(next, "Your drawing is changed.");
    mark(at, { state: "used" });
    box.current?.focus();
  }

  function takeBack(at: number) {
    if (!undo) return;
    onReplace(putBack(undo.before, diagram), "The last change is undone.");
    setUndo(null);
    mark(at, { state: "undone" });
    box.current?.focus();
  }

  return (
    <section aria-label="Describe your drawing" className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 rounded-lg border border-border p-4">
      <p className="flex items-center gap-2 font-semibold">
        <WandSparkles className="size-4 text-primary" aria-hidden="true" /> Describe it, and we&apos;ll draw it
      </p>
      <div ref={log} role="log" aria-label="What you asked to draw" tabIndex={0} className="max-h-112 min-h-0 flex-1 overflow-y-auto lg:max-h-none">
        <ol className="grid gap-3 break-words">
          <li className={BUBBLE}>
            <p>Say what to add, change or remove. I draw only what you say, and you see it before it goes in.</p>
            <p className="text-sm">For example: {words.example}</p>
          </li>
          {messages.map((message, at) => (
            <li key={at} className="grid gap-3">
              <p className="ml-auto max-w-[85%] min-w-0 rounded-lg bg-primary p-3 whitespace-pre-wrap text-primary-foreground">
                <span className="sr-only">You: </span>
                {message.text}
              </p>
              <div className={BUBBLE}>
                <DrawnChanges
                  answer={message.answer}
                  state={message.state}
                  words={drawWords(messageType(message, type))}
                  diagram={diagram}
                  onUse={(next) => put(at, next)}
                  onDrop={() => {
                    mark(at, { state: "not-used" });
                    // This button is gone now.
                    box.current?.focus();
                  }}
                  onUndo={at === lastUsed && canUndo ? () => takeBack(at) : null}
                />
              </div>
            </li>
          ))}
        </ol>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-text`}>What to draw</Label>
        <Textarea ref={box} id={`${id}-text`} rows={2} value={text} maxLength={MAX_DESCRIPTION_CHARS} aria-describedby={`${id}-note`} onChange={(event) => setText(event.target.value)} onKeyDown={onKeyDown} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={busy || !text.trim()} onClick={() => void send()}>
            <Send aria-hidden="true" /> Draw it
          </Button>
          {messages.length > 0 && (
            <Button type="button" size="sm" variant="outline" onClick={() => saveText(drawingChatFile({ title, turns: messages.map((message) => ({ said: message.text, reply: replyLines(message, type) })), now: new Date() }))}>
              <Download aria-hidden="true" /> Download this chat
            </Button>
          )}
          {kept && messages.length > 0 && (
            <ClearChat
              note="Your drawing stays, and what you asked today still counts."
              disabled={busy}
              onClear={() => {
                setMessages([]);
                setUndo(null);
              }}
            />
          )}
        </div>
        <p id={`${id}-note`} className="text-xs text-muted-foreground">
          What you type here and your drawing go to Claude. Your account isn&apos;t sent. {!kept || stays === false ? "This chat goes when you leave the page, so download it if you want to keep it." : "This chat is only in this browser. On a shared computer, clear it before you go."}
        </p>
      </div>
    </section>
  );
}
