"use client";

import { Undo2, WandSparkles } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";

import { DiagramView } from "@/components/homework/diagram-view";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Drawn } from "@/lib/homework/describe-drawing";
import { MAX_DESCRIPTION_CHARS } from "@/lib/homework/design-limits";
import type { Diagram } from "@/lib/homework/diagram";
import { applyChanges, changeToText } from "@/lib/homework/table-changes";

/** Asks for the changes a description makes to a drawing. `problem` says why there are none. */
export type AskToDraw = (text: string, diagram: Diagram) => Promise<Drawn | { problem: string }>;

const NOTHING = "There's nothing to draw in that yet. Say which tables you want and what goes in each one. Working out which ones you need is your part.";
const NOT_YOURS = "That didn't turn into anything we can draw. Name each table and column the way you want it written. For an arrow, say which table points at which.";
const LEFT_OUT = "Something came back that you didn't say, so it's left out. If a name is missing, type it the way you want it written.";

/** Describe a change to the tables, see it, and then put it in. */
export function DescribeDrawing({ diagram, onAsk, onReplace }: { diagram: Diagram; onAsk: AskToDraw; /** Puts in a whole drawing, and says what happened. */ onReplace: (diagram: Diagram, said: string) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** The drawing before the last change that went in, and what it became. */
  const [undo, setUndo] = useState<{ before: Diagram; after: string } | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const next = drawn && applyChanges(diagram, drawn.changes);
  // Once they change something by hand, undoing would take that away too.
  const canUndo = undo !== null && !drawn && undo.after === JSON.stringify(diagram);

  async function ask(event: FormEvent) {
    event.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true);
    setProblem(null);
    setDrawn(null);
    const answer = await onAsk(text.trim(), diagram);
    setBusy(false);
    if ("problem" in answer) setProblem(answer.problem);
    else if (answer.changes.length === 0) setProblem(answer.leftOut ? NOT_YOURS : NOTHING);
    else setDrawn(answer);
  }

  function put() {
    if (!next) return;
    setUndo({ before: diagram, after: JSON.stringify(next) });
    onReplace(next, "Your drawing is changed.");
    setDrawn(null);
    setText("");
    box.current?.focus();
  }

  return (
    <div className="grid gap-3 rounded-lg border border-border p-4">
      <form onSubmit={(event) => void ask(event)} className="grid gap-2">
        <Label htmlFor={`${id}-text`}>Describe it, and we&apos;ll draw it</Label>
        <Textarea
          ref={box}
          id={`${id}-text`}
          rows={3}
          value={text}
          readOnly={busy}
          maxLength={MAX_DESCRIPTION_CHARS}
          placeholder="A books table with title and author. A shelves table with room. An arrow from books to shelves."
          aria-describedby={`${id}-note`}
          onChange={(event) => setText(event.target.value)}
        />
        <p id={`${id}-note`} className="text-sm text-muted-foreground">
          It draws only what you say, and you see it before it goes in. This sends what you type and your drawing to Claude. Your account isn&apos;t sent.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={busy || !text.trim()}>
            <WandSparkles aria-hidden="true" /> {busy ? "Drawing…" : "Draw it"}
          </Button>
          {canUndo && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                onReplace(undo.before, "The last change is undone.");
                setUndo(null);
                box.current?.focus();
              }}
            >
              <Undo2 aria-hidden="true" /> Undo
            </Button>
          )}
        </div>
      </form>
      {problem && (
        <p role="alert" className="text-sm">
          {problem}
        </p>
      )}
      <div aria-live="polite" className="empty:hidden">
        {drawn && next && (
          <div className="grid gap-3">
            <p className="font-semibold">This would change:</p>
            <ul className="grid list-disc gap-1 pl-5 break-words">
              {drawn.changes.map((change, at) => (
                <li key={at}>{changeToText(change)}</li>
              ))}
            </ul>
            {drawn.leftOut && <p className="text-sm">{LEFT_OUT}</p>}
            <DiagramView diagram={next} caption="How it would look" className="h-72" />
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={put}>
                Use this
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setDrawn(null)}>
                Don&apos;t use it
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
