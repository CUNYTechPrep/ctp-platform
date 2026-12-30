"use client";

import { ListOrdered, Plus, Table, Trash2, Workflow, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";

import type { AskToDraw } from "@/components/homework/describe-drawing";
import { DiagramEditor } from "@/components/homework/diagram-editor";
import { DiagramView } from "@/components/homework/diagram-view";
import { SequenceEditor } from "@/components/homework/sequence-editor";
import { UndoNote } from "@/components/homework/undo-note";
import { drawingName, type Desk } from "@/components/homework/use-chat-drawing";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { MAX_DIAGRAMS, MAX_EXPLANATION_CHARS } from "@/lib/homework/design-limits";
import type { Earlier } from "@/lib/homework/describe-drawing";
import type { DesignAnswer } from "@/lib/homework/design-answers";
import { pageClosed, readDrawChats, writeDrawChats, type DrawMessage, type KeptDrawChat } from "@/lib/homework/kept-draw-chat";
import { setBeforeSessions } from "@/lib/homework/kept-sessions";
import type { Diagram } from "@/lib/homework/diagram";
import { DIAGRAM_TYPE_LABELS, DIAGRAM_TYPES, kindsOf, typeOf, type DiagramType } from "@/lib/homework/diagram-types";

type Row = DesignAnswer & { key: number };
const blank = (type: DiagramType): DesignAnswer => ({ title: "", diagram: { type, nodes: [], edges: [] }, explanation: "" });

const TYPE_ICONS: Record<DiagramType, LucideIcon> = { tables: Table, system: Workflow, sequence: ListOrdered };
const TYPE_ABOUT: Record<DiagramType, string> = { tables: "Tables, their columns, and how they connect", system: "Servers, databases, queues and the like, and what goes between them", sequence: "Who does what, step by step" };

function TypeIcon({ type, className }: { type: DiagramType; className?: string }) {
  const Icon = TYPE_ICONS[type];
  return <Icon aria-hidden="true" className={className} />;
}

function TypeName({ type }: { type: DiagramType }) {
  return (
    <p className="flex items-center gap-1.5 text-sm font-semibold">
      <TypeIcon type={type} className="size-4" /> {DIAGRAM_TYPE_LABELS[type]}
    </p>
  );
}

function fromBrowser(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** False when the browser refuses. */
function toBrowser(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else setBeforeSessions(localStorage, key, value);
    return true;
  } catch {
    return false;
  }
}

/** A design answer to fill in: one to five drawings, each with a title and what it shows. */
export function DesignAnswerEditor({ title: exercise, initial, type: own, onChange, onDescribe, chatKey, editor, tab }: { /** The exercise's title. */ title?: string; initial: DesignAnswer[]; /** The exercise's own type. The first drawing has it. */ type: DiagramType; /** `keys` tells the drawings apart, also after one is removed. */ onChange: (answers: DesignAnswer[], keys: number[]) => void; onDescribe?: AskToDraw; /** What the browser keeps the chats about the drawings under. */ chatKey?: string; /** For a chat somewhere else on the page: gets how to put in a whole drawing, by its key. */ editor?: RefObject<Desk["replace"] | null>; /** Which drawing is open, when something else on the page opens them too. */ tab?: Pick<Desk, "open" | "setOpen"> }) {
  const nextKey = useRef(Math.max(initial.length, 1));
  const [rows, setRows] = useState<Row[]>(() => (initial.length > 0 ? initial : [blank(own)]).map((answer, key) => ({ ...answer, diagram: { ...answer.diagram, type: typeOf(answer.diagram, own) }, key })));
  // Drawings report on their own time, so each change starts from the newest rows.
  const newest = useRef(rows);

  function update(next: Row[]) {
    newest.current = next;
    setRows(next);
    onChange(next.map(({ title, diagram, explanation }) => ({ title, diagram, explanation })), next.map(({ key }) => key));
  }
  const [openHere, setOpenHere] = useState(0);
  const [picked, setOpen] = tab ? [tab.open, tab.setOpen] : [openHere, setOpenHere];
  const open = rows.some(({ key }) => key === picked) ? picked : rows[0]!.key;
  const change = (key: number, patch: Partial<DesignAnswer>) => update(newest.current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const replaces = useRef(new Map<number, (diagram: Diagram, said: string) => void>());
  useEffect(() => {
    if (editor) editor.current = (key, diagram, said) => replaces.current.get(key)?.(diagram, said);
  }, [editor]);

  /** Each drawing's chat, by the key of its row. Read from the browser the first time one is asked for, when the rows are still the saved ones. */
  const chats = useRef<Map<number, DrawMessage[]> | null>(null);
  function allChats(at: string) {
    chats.current ??= new Map(readDrawChats(fromBrowser(at)).map((chat, key) => [key, chat]));
    return chats.current;
  }
  /** In the order of the drawings, because that's how the answer is saved. */
  function keepChats(at: string): boolean {
    const all = allChats(at);
    return toBrowser(at, writeDrawChats(newest.current.map(({ key }) => all.get(key) ?? [])));
  }
  const keptFor = (key: number, at: string): KeptDrawChat => ({
    // When they removed the drawing before an answer came, nothing waits for it anymore.
    read: () => (allChats(at).get(key) ?? []).map((message) => ({ ...message, answer: message.answer ?? pageClosed })),
    write: (messages) => {
      allChats(at).set(key, messages);
      return keepChats(at);
    },
  });
  function add(type: DiagramType) {
    const key = nextKey.current++;
    update([...newest.current, { ...blank(type), key }]);
    setOpen(key);
  }
  /** Gets the focus when the button they pressed is gone. */
  const list = useRef<HTMLDivElement>(null);
  /** The last one they removed, and where it was. */
  const [removed, setRemoved] = useState<{ row: Row; at: number } | null>(null);
  const [said, setSaid] = useState("");
  function remove(key: number) {
    const at = newest.current.findIndex((row) => row.key === key);
    setRemoved({ row: newest.current[at]!, at });
    setSaid("Removed.");
    update(newest.current.filter((row) => row.key !== key));
    setOpen(newest.current[Math.min(at, newest.current.length - 1)]!.key);
    list.current?.focus();
    if (chatKey) keepChats(chatKey);
  }
  /** With the same key, so its chat comes back too. */
  function putBack({ row, at }: { row: Row; at: number }) {
    update([...newest.current.slice(0, at), row, ...newest.current.slice(at)]);
    setOpen(row.key);
    setRemoved(null);
    setSaid("The diagram is back.");
    list.current?.focus();
    if (chatKey) keepChats(chatKey);
  }

  return (
    <Tabs value={String(open)} onValueChange={(key) => setOpen(Number(key))} className="grid min-w-0 gap-4">
      <div ref={list} tabIndex={-1} className="flex flex-wrap items-center justify-between gap-2 outline-none">
        {rows.length === 1 ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <h2 className="font-heading text-xl font-semibold">Your diagram</h2>
            {rows[0]!.diagram.nodes.length > 0 && <TypeName type={typeOf(rows[0]!.diagram, own)} />}
          </div>
        ) : (
          <TabsList aria-label="Your diagrams" className="h-auto max-w-full flex-wrap justify-start">
            {rows.map(({ key, diagram }, index) => (
              <TabsTrigger key={key} value={String(key)} className="max-w-56 gap-1.5">
                <TypeIcon type={typeOf(diagram, own)} className="size-4 shrink-0" />
                <span className="truncate">{drawingName(rows, index)}</span>
                <span className="sr-only">({DIAGRAM_TYPE_LABELS[typeOf(diagram, own)]})</span>
              </TabsTrigger>
            ))}
          </TabsList>
        )}
        {rows.length < MAX_DIAGRAMS && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="outline">
                <Plus aria-hidden="true" /> Add another diagram
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-w-72">
              {DIAGRAM_TYPES.map((type) => (
                <DropdownMenuItem key={type} onSelect={() => add(type)} className="items-start gap-2">
                  <TypeIcon type={type} className="mt-0.5" />
                  <span className="grid">
                    <span className="font-semibold">{DIAGRAM_TYPE_LABELS[type]}</span>
                    <span className="text-xs">{TYPE_ABOUT[type]}</span>
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <UndoNote said={said} about="the diagram" onUndo={removed && rows.length < MAX_DIAGRAMS ? () => putBack(removed) : null} />
      {rows.map((row, index) => {
        const name = rows.length === 1 ? "Your diagram" : `Diagram ${index + 1}`;
        const type = typeOf(row.diagram, own);
        const editorProps = {
          initial: row.diagram,
          label: name,
          title: exercise && (rows.length === 1 ? exercise : `${exercise}, diagram ${index + 1}`),
          onChange: (diagram: Diagram) => change(row.key, { diagram: { ...diagram, type } }),
          onDescribe: onDescribe && ((text: string, diagram: Diagram, earlier: Earlier[]) => onDescribe(text, { ...diagram, type }, earlier)),
          keptChat: chatKey ? keptFor(row.key, chatKey) : undefined,
          onReady: editor && ((replace: (diagram: Diagram, said: string) => void) => void replaces.current.set(row.key, replace)),
        };
        return (
          // All of them stay on the page, so nothing half typed is lost when they look at another one.
          <TabsContent key={row.key} value={String(row.key)} forceMount {...(rows.length === 1 && { role: "region", "aria-labelledby": undefined, "aria-label": name, tabIndex: -1 })} className="mt-0 grid min-w-0 gap-4 data-[state=inactive]:hidden">
            <div className="flex flex-wrap items-end gap-2">
              <div className="grid min-w-0 flex-1 gap-1.5">
                <Label htmlFor={`title-${row.key}`}>Title</Label>
                <Input id={`title-${row.key}`} value={row.title} maxLength={120} onChange={(event) => change(row.key, { title: event.target.value })} />
              </div>
              {row.diagram.nodes.length === 0 && (
                <div className="grid gap-1.5">
                  <Label htmlFor={`type-${row.key}`}>Type</Label>
                  <Select value={type} onValueChange={(picked) => change(row.key, { diagram: { ...row.diagram, type: picked as DiagramType } })}>
                    <SelectTrigger id={`type-${row.key}`} className="w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DIAGRAM_TYPES.map((one) => (
                        <SelectItem key={one} value={one}>
                          {DIAGRAM_TYPE_LABELS[one]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {rows.length > 1 && (
                <Button type="button" variant="ghost" onClick={() => remove(row.key)}>
                  <Trash2 aria-hidden="true" /> Remove<span className="sr-only"> diagram {index + 1}</span>
                </Button>
              )}
            </div>
            {type === "sequence" ? <SequenceEditor {...editorProps} /> : <DiagramEditor key={type} {...editorProps} kinds={kindsOf(type)} />}
            <div className="grid gap-1.5">
              <Label htmlFor={`explanation-${row.key}`}>What it shows, and why you drew it this way</Label>
              <Textarea id={`explanation-${row.key}`} rows={5} value={row.explanation} maxLength={MAX_EXPLANATION_CHARS} onChange={(event) => change(row.key, { explanation: event.target.value })} />
            </div>
          </TabsContent>
        );
      })}
    </Tabs>
  );
}

/** The same answer, to read. */
export function DesignAnswerView({ answers }: { answers: DesignAnswer[] }) {
  if (answers.length === 0) return <p>Nothing drawn yet.</p>;
  return (
    <div className="grid gap-8">
      {answers.map(({ title, diagram, explanation }, index) => (
        <div key={index} className="grid gap-3">
          {diagram.type && <TypeName type={diagram.type} />}
          <DiagramView diagram={diagram} caption={title.trim() || `Diagram ${index + 1}`} className="h-96" />
          <p className="whitespace-pre-wrap">{explanation || "No explanation yet."}</p>
        </div>
      ))}
    </div>
  );
}
