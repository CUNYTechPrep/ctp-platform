"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";

import type { AskToDraw } from "@/components/homework/describe-drawing";
import { DiagramEditor } from "@/components/homework/diagram-editor";
import { DiagramView } from "@/components/homework/diagram-view";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_DIAGRAMS, MAX_EXPLANATION_CHARS } from "@/lib/homework/design-limits";
import type { DesignAnswer } from "@/lib/homework/design-answers";
import type { DiagramKind } from "@/lib/homework/diagram";

type Row = DesignAnswer & { key: number };
const blank = (): DesignAnswer => ({ title: "", diagram: { nodes: [], edges: [] }, explanation: "" });

/** A design answer to fill in: one to five drawings, each with a title and what it shows. */
export function DesignAnswerEditor({ title: exercise, initial, kinds, onChange, onDescribe }: { /** The exercise's title. */ title?: string; initial: DesignAnswer[]; kinds: DiagramKind[]; onChange: (answers: DesignAnswer[]) => void; onDescribe?: AskToDraw }) {
  const nextKey = useRef(Math.max(initial.length, 1));
  const [rows, setRows] = useState<Row[]>(() => (initial.length > 0 ? initial : [blank()]).map((answer, key) => ({ ...answer, key })));
  // Drawings report on their own time, so each change starts from the newest rows.
  const newest = useRef(rows);

  function update(next: Row[]) {
    newest.current = next;
    setRows(next);
    onChange(next.map(({ title, diagram, explanation }) => ({ title, diagram, explanation })));
  }
  const change = (key: number, patch: Partial<DesignAnswer>) => update(newest.current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  return (
    <div className="grid gap-10">
      {rows.map((row, index) => {
        const name = rows.length === 1 ? "Your diagram" : `Diagram ${index + 1}`;
        return (
          <section key={row.key} aria-label={name} className="grid gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-heading text-xl font-semibold">{name}</h2>
              {rows.length > 1 && (
                <Button type="button" size="sm" variant="ghost" onClick={() => update(newest.current.filter(({ key }) => key !== row.key))}>
                  <Trash2 aria-hidden="true" /> Remove<span className="sr-only"> diagram {index + 1}</span>
                </Button>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`title-${row.key}`}>Title</Label>
              <Input id={`title-${row.key}`} value={row.title} maxLength={120} onChange={(event) => change(row.key, { title: event.target.value })} />
            </div>
            <DiagramEditor initial={row.diagram} kinds={kinds} label={name} title={exercise && (rows.length === 1 ? exercise : `${exercise}, diagram ${index + 1}`)} onChange={(diagram) => change(row.key, { diagram })} onDescribe={onDescribe} />
            <div className="grid gap-1.5">
              <Label htmlFor={`explanation-${row.key}`}>What it shows, and why you drew it this way</Label>
              <Textarea id={`explanation-${row.key}`} rows={5} value={row.explanation} maxLength={MAX_EXPLANATION_CHARS} onChange={(event) => change(row.key, { explanation: event.target.value })} />
            </div>
          </section>
        );
      })}
      {rows.length < MAX_DIAGRAMS && (
        <Button type="button" variant="outline" className="w-fit" onClick={() => update([...newest.current, { ...blank(), key: nextKey.current++ }])}>
          <Plus aria-hidden="true" /> Add another diagram
        </Button>
      )}
    </div>
  );
}

/** The same answer, to read. */
export function DesignAnswerView({ answers }: { answers: DesignAnswer[] }) {
  if (answers.length === 0) return <p>Nothing drawn yet.</p>;
  return (
    <div className="grid gap-8">
      {answers.map(({ title, diagram, explanation }, index) => (
        <div key={index} className="grid gap-3">
          <DiagramView diagram={diagram} caption={title.trim() || `Diagram ${index + 1}`} className="h-96" />
          <p className="whitespace-pre-wrap">{explanation || "No explanation yet."}</p>
        </div>
      ))}
    </div>
  );
}
