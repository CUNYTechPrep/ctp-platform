"use client";

import "@xyflow/react/dist/base.css";
import "./diagram.css";

import { Background, ConnectionLineType, ConnectionMode, Controls, ReactFlow, ReactFlowProvider, useEdgesState, useNodesState, useReactFlow, type Edge } from "@xyflow/react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";

import { DescribeDrawing, putBack, type AskToDraw } from "@/components/homework/describe-drawing";
import { diagramEdgeTypes } from "@/components/homework/diagram-edge";
import { diagramNodeTypes, type DiagramFlowNode } from "@/components/homework/diagram-node";
import { UndoNote } from "@/components/homework/undo-note";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { MAX_ARROWS, MAX_PIECES } from "@/lib/homework/design-limits";
import type { Diagram, DiagramKind } from "@/lib/homework/diagram";
import { columnOf, fromFlow, onNearestSides, toFlow, toFlowEdge } from "@/lib/homework/diagram-flow";
import { GRID, onGrid, placeAt } from "@/lib/homework/diagram-grid";
import { diagramToText } from "@/lib/homework/diagram-text";
import type { KeptDrawChat } from "@/lib/homework/kept-draw-chat";
import { PIECES } from "@/lib/homework/diagram-pieces";
import { readTableForm } from "@/lib/homework/table-form";
import { freshId } from "@/lib/homework/fresh-id";
import { cn } from "@/lib/utils";

export type DiagramEditorProps = {
  initial: Diagram;
  /** The pieces this exercise uses, in the order of the buttons. */
  kinds: DiagramKind[];
  /** Names the drawing for screen readers. */
  label: string;
  /** The exercise, for the chat they can download. Without it, the file goes by `label`. */
  title?: string;
  onChange: (diagram: Diagram) => void;
  /** Draws what they describe, in a chat next to the drawing. The forms are then in a tab beside it. Left out where describing isn't offered. */
  onDescribe?: AskToDraw;
  /** Where the browser keeps that chat. */
  keptChat?: KeptDrawChat;
  /** For a chat somewhere else on the page, which draws in it too. It gets the way to put in a whole drawing. */
  onReady?: (replace: (diagram: Diagram, said: string) => void) => void;
};

/** Keeps what they changed in an open form. False when it can't be kept the way they typed it, and the form says why. */
type Settle = RefObject<(() => boolean) | null>;
/** What an open form needs, besides what it's about. */
type Opened = { settle: Settle; /** A new one each time they pick it, so its first box gets the focus again. */ picked: { focus: boolean }; /** Escape. It's still picked in the drawing after, for the arrow keys and Delete. */ onClose: () => void; /** The button. It isn't picked anymore either. */ onDone: () => void; onRemove: () => void };

/** Puts them in the first box to change, with what it says selected. The page stays where it is. */
function useFocusOn(box: RefObject<HTMLInputElement | null>, picked: Opened["picked"] | undefined) {
  useEffect(() => {
    if (!picked?.focus) return;
    box.current?.focus({ preventScroll: true });
    box.current?.select();
  }, [box, picked]);
}

/** Escape closes a form that's open on something. In a list that's open in it, Escape is about the list. */
const onEscape = (close: (() => void) | undefined) => (event: KeyboardEvent<HTMLFormElement>) => {
  if (event.key === "Escape" && close && event.currentTarget.contains(event.target as Node)) close();
};

/** Save, Close and Remove for something that's drawn, or one button to add it. Saving leaves the form open. */
function FormButtons({ add, ready, opened, changed, saved }: { add: ReactNode; ready: boolean; opened: Opened | undefined; changed: boolean; saved: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="submit" size="sm" disabled={!ready}>
        {opened ? "Save" : (
          <>
            <Plus aria-hidden="true" /> {add}
          </>
        )}
      </Button>
      {opened && (
        <>
          <Button type="button" size="sm" variant="outline" onClick={opened.onDone}>
            {changed ? "Cancel" : "Close"}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={opened.onRemove}>
            <Trash2 aria-hidden="true" /> Remove
          </Button>
          {/* A screen reader hears what changed from the drawing. */}
          {saved && !changed && (
            <span aria-hidden="true" className="text-sm text-muted-foreground">
              Saved
            </span>
          )}
        </>
      )}
    </div>
  );
}

function PieceForm({ label, kinds, editing, opened, onSubmit }: { /** Names the drawing. There can be a few on a page. */ label: string; kinds: DiagramKind[]; editing?: DiagramFlowNode; opened?: Opened; onSubmit: (piece: DiagramFlowNode["data"]) => boolean }) {
  const id = useId();
  const [kind, setKind] = useState<DiagramKind>(editing?.data.kind ?? kinds[0]!);
  const [name, setName] = useState(editing?.data.label ?? "");
  const [columns, setColumns] = useState((editing?.data.columns ?? []).join("\n"));
  const [keys, setKeys] = useState((editing?.data.keys ?? []).join(", "));
  /** What can't be kept the way they typed it. */
  const [problem, setProblem] = useState("");
  const nameBox = useRef<HTMLInputElement>(null);
  useFocusOn(nameBox, opened?.picked);
  const typed = JSON.stringify([kind, name, columns, keys]);
  const [before, setBefore] = useState(typed);
  const [saved, setSaved] = useState(false);
  useImperativeHandle(opened?.settle, () => () => typed === before || save());

  function save(): boolean {
    const label = name.trim();
    if (!label) {
      setProblem("It needs a name.");
      return false;
    }
    const table = kind === "table" ? readTableForm(columns, keys) : null;
    setProblem(table?.ok === false ? table.message : "");
    if (table?.ok === false) return false;
    return onSubmit({ label, kind, ...(table && { columns: table.columns, ...(table.keys.length > 0 && { keys: table.keys }) }) });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!save()) return;
    if (opened) {
      // It stays open until they pick something else or nothing.
      setBefore(typed);
      setSaved(true);
      return;
    }
    setName("");
    setColumns("");
    setKeys("");
    nameBox.current?.focus();
  }

  const title = editing ? `Change ${editing.data.label}` : kinds.length === 1 ? `Add a ${PIECES[kinds[0]!].label.toLowerCase()}` : "Add a piece";
  return (
    <form onSubmit={submit} onKeyDown={onEscape(opened?.onClose)} className="grid content-start gap-3 rounded-lg border border-border p-4" aria-label={`${title}. ${label}`}>
      <p className="font-semibold">{title}</p>
      {kinds.length > 1 && (
        <div role="group" aria-label="Kind" className="flex flex-wrap gap-1.5">
          {kinds.map((option) => {
            const { icon: Icon, label } = PIECES[option];
            return (
              <Button key={option} type="button" size="sm" variant={kind === option ? "default" : "outline"} aria-pressed={kind === option} onClick={() => setKind(option)}>
                <Icon aria-hidden="true" /> {label}
              </Button>
            );
          })}
        </div>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input ref={nameBox} id={`${id}-name`} value={name} maxLength={80} autoComplete="off" onChange={(event) => setName(event.target.value)} />
      </div>
      {kind === "table" && (
        <>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-columns`}>Columns, one on each line</Label>
          <Textarea id={`${id}-columns`} rows={4} className="font-mono" value={columns} spellCheck={false} onChange={(event) => setColumns(event.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-keys`}>Primary key (optional)</Label>
          <Input id={`${id}-keys`} className="font-mono" value={keys} autoComplete="off" spellCheck={false} aria-describedby={`${id}-keys-note`} onChange={(event) => setKeys(event.target.value)} />
          <p id={`${id}-keys-note`} className="text-sm text-muted-foreground">
            The name of one of the columns above. For more than one, put a comma between them.
          </p>
        </div>
        </>
      )}
      {problem && (
        <p role="alert" className="text-sm break-words text-destructive">
          {problem}
        </p>
      )}
      <FormButtons add="Add" ready={name.trim() !== ""} opened={opened} changed={typed !== before} saved={saved} />
    </form>
  );
}

/** A select can't have an empty value, and no column is longer than 80. */
const WHOLE_TABLE = "-".repeat(81);

type Arrow = Omit<Diagram["edges"][number], "id">;

function ArrowForm({ drawing, nodes, editing, opened, onSubmit }: { drawing: string; nodes: DiagramFlowNode[]; editing?: Arrow; opened?: Opened; onSubmit: (arrow: Arrow) => boolean }) {
  const id = useId();
  const [from, setFrom] = useState(editing?.source ?? "");
  const [to, setTo] = useState(editing?.target ?? "");
  /** "" is the whole table. */
  const [columns, setColumns] = useState({ from: editing?.sourceColumn ?? "", to: editing?.targetColumn ?? "" });
  const [label, setLabel] = useState(editing?.label ?? "");
  const [bothWays, setBothWays] = useState(editing?.bothWays ?? false);
  const labelBox = useRef<HTMLInputElement>(null);
  useFocusOn(labelBox, opened?.picked);
  const has = (value: string) => nodes.some((node) => node.id === value);
  const columnsOf = (value: string) => nodes.find((node) => node.id === value)?.data.columns ?? [];
  const columnIn = (value: string, column: string) => (columnsOf(value).includes(column) ? column : undefined);
  const ready = has(from) && has(to) && from !== to;
  const typed = JSON.stringify([from, to, columns, label, bothWays]);
  const [before, setBefore] = useState(typed);
  const [saved, setSaved] = useState(false);
  /** Two ends on the same piece aren't an arrow. */
  const [problem, setProblem] = useState("");
  useImperativeHandle(opened?.settle, () => () => typed === before || save());

  function save(): boolean {
    setProblem(ready ? "" : "An arrow goes from one to another.");
    return ready && onSubmit({ source: from, target: to, sourceColumn: columnIn(from, columns.from), targetColumn: columnIn(to, columns.to), bothWays, label: label.trim() || undefined });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!save()) return;
    if (opened) {
      // It stays open until they pick something else or nothing.
      setBefore(typed);
      setSaved(true);
      return;
    }
    setTo("");
    setColumns({ from: "", to: "" });
    setLabel("");
    setBothWays(false);
  }

  const picker = (name: string, value: string, set: (value: string) => void) => (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={`${id}-${name}`}>{name}</Label>
      <Select value={has(value) ? value : ""} onValueChange={set} disabled={nodes.length < 2}>
        <SelectTrigger id={`${id}-${name}`}>
          <SelectValue placeholder="Pick one" />
        </SelectTrigger>
        <SelectContent>
          {nodes.map((node) => (
            <SelectItem key={node.id} value={node.id}>
              {node.data.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  const columnPicker = (name: string, table: string, end: "from" | "to") =>
    columnsOf(table).length > 0 && (
      <div className="grid min-w-0 gap-1.5">
        <Label htmlFor={`${id}-${end}-column`}>{name}</Label>
        <Select value={columnIn(table, columns[end]) ?? WHOLE_TABLE} onValueChange={(value) => setColumns((now) => ({ ...now, [end]: value === WHOLE_TABLE ? "" : value }))}>
          <SelectTrigger id={`${id}-${end}-column`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={WHOLE_TABLE}>The whole table</SelectItem>
            {columnsOf(table).map((column) => (
              <SelectItem key={column} value={column}>
                {column}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );

  const nameOf = (value: string | undefined) => nodes.find((node) => node.id === value)?.data.label;
  const title = editing ? `Change the arrow from ${nameOf(editing.source)} to ${nameOf(editing.target)}` : "Add an arrow";
  return (
    <form onSubmit={submit} className="grid content-start gap-3 rounded-lg border border-border p-4" onKeyDown={onEscape(opened?.onClose)} aria-label={`${title}. ${drawing}`}>
      <p className="font-semibold break-words">{title}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid min-w-0 content-start gap-3">
          {picker("From", from, setFrom)}
          {columnPicker("From column", from, "from")}
        </div>
        <div className="grid min-w-0 content-start gap-3">
          {picker("To", to, setTo)}
          {columnPicker("To column", to, "to")}
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-label`}>What it says (optional)</Label>
        <Input ref={labelBox} id={`${id}-label`} value={label} maxLength={80} autoComplete="off" onChange={(event) => setLabel(event.target.value)} />
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id={`${id}-both`} checked={bothWays} onCheckedChange={(checked) => setBothWays(checked === true)} />
        <Label htmlFor={`${id}-both`}>It goes both ways</Label>
      </div>
      {problem && !ready && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      <FormButtons add="Add arrow" ready={ready} opened={opened} changed={typed !== before} saved={saved} />
    </form>
  );
}

/** What's drawn, for screen readers, while the list with the forms isn't on the page. */
function DrawingInWords({ diagram }: { diagram: Diagram }) {
  const { parts, arrows } = diagramToText(diagram);
  return (
    <ul className="sr-only" aria-label="Everything in the diagram">
      {parts.length === 0 && <li>Nothing yet.</li>}
      {[...parts, ...arrows.map((arrow) => `Arrow: ${arrow}`)].map((line, index) => (
        <li key={index}>{line}</li>
      ))}
    </ul>
  );
}

/** What the open form is about. */
type Picked = { type: "piece" | "arrow"; id: string; focus: boolean };

/** Typing on a phone opens a keyboard over half the page, so there they tap the box themselves. */
const hasMouse = () => window.matchMedia("(pointer: fine)").matches;

/** The same one each time, or React Flow would start over on every render. */
const SNAP: [number, number] = [GRID, GRID];

function Editor({ initial, kinds, label, title = label, onChange, onDescribe, keptChat, onReady }: DiagramEditorProps) {
  const [start] = useState(() => toFlow(onGrid(initial)));
  const [nodes, setNodes, onNodesChange] = useNodesState<DiagramFlowNode>(start.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(start.edges);
  const [picked, setPicked] = useState<Picked | null>(null);
  const settle: Settle = useRef(null);
  const [tab, setTab] = useState("chat");
  /** While they drag an arrow, so every piece shows where it can end. */
  const [connecting, setConnecting] = useState(false);
  const [said, setSaid] = useState("");
  /** Why the last thing they tried did nothing. */
  const [refused, setRefused] = useState("");
  /** The drawing before they took something out, until the next change. */
  const [removed, setRemoved] = useState<Diagram | null>(null);
  const say = (text: string, before: Diagram | null = null) => {
    setSaid(text);
    setRefused("");
    setRemoved(before);
  };
  const flow = useReactFlow();
  const report = useRef(onChange);
  const last = useRef(JSON.stringify(fromFlow(start.nodes, start.edges)));

  useEffect(() => {
    report.current = onChange;
  }, [onChange]);

  // Measuring and picking also come through here, so only a real change is passed on.
  useEffect(() => {
    if (nodes.some((node) => node.dragging)) return;
    const diagram = fromFlow(nodes, edges);
    const json = JSON.stringify(diagram);
    if (json === last.current) return;
    last.current = json;
    report.current(diagram);
  }, [nodes, edges]);

  const canvas = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  /** For when the button they pressed is gone. The list isn't there without a piece, or while they look at the chat. */
  const toList = (pieces: number) => (pieces > 0 && list.current?.checkVisibility() ? list : canvas).current?.focus({ preventScroll: true });
  async function deleteWithKey(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Delete" && event.key !== "Backspace") return;
    if ((event.target as HTMLElement).closest("button, input, textarea")) return;
    const picked = { nodes: nodes.filter(({ selected }) => selected), edges: edges.filter(({ selected }) => selected) };
    if (picked.nodes.length + picked.edges.length === 0) return;
    event.preventDefault();
    const before = fromFlow(nodes, edges);
    await flow.deleteElements(picked);
    setRemoved(before);
    // What had the focus is gone now.
    canvas.current?.focus();
  }

  // The nearest sides change when a box moves, by mouse or by keyboard.
  const drawn = useMemo(() => onNearestSides(edges, nodes), [edges, nodes]);
  const piece = picked?.type === "piece" ? nodes.find((node) => node.id === picked.id) : undefined;
  const arrow = picked?.type === "arrow" ? edges.find((edge) => edge.id === picked.id) : undefined;
  const nameOf = (id: string) => nodes.find((node) => node.id === id)?.data.label ?? id;

  const select = (now: Pick<Picked, "type" | "id"> | null) => {
    setNodes((all) => all.map((node) => ({ ...node, selected: now?.type === "piece" && node.id === now.id })));
    setEdges((all) => all.map((edge) => ({ ...edge, selected: now?.type === "arrow" && edge.id === now.id })));
  };

  /** Opens the form for a piece or an arrow. What they changed in the one that's open is kept first. */
  function open(next: Picked) {
    const same = picked?.type === next.type && picked.id === next.id;
    if (picked && !same && settle.current?.() === false) {
      // It says why it can't be kept, so that's the one they're still on.
      select(picked);
      return;
    }
    select(next);
    setPicked(next);
    setTab("palette");
  }

  /** One click only picks something. With the forms already open, they go along to it. The focus stays in the drawing, for the arrow keys and Delete. */
  function switchTo(event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }, next: Omit<Picked, "focus">) {
    // With one of these held they're picking a few to move together.
    if (event.shiftKey || event.metaKey || event.ctrlKey) return;
    if (onDescribe ? tab === "palette" : picked) open({ ...next, focus: false });
  }

  /** Back to adding things. */
  function leave() {
    if (!picked) return;
    if (settle.current?.() === false) select(picked);
    else setPicked(null);
  }

  /** The form is gone, so they go to the drawing. The piece is still picked there, and the Delete key takes it away. */
  function close() {
    setPicked(null);
    canvas.current?.focus({ preventScroll: true });
  }

  // These say whether it worked, so a form only empties or closes when it did.
  function changePiece(id: string, data: DiagramFlowNode["data"]): boolean {
    setNodes((all) => all.map((node) => (node.id === id ? { ...node, data } : node)));
    say(`Changed ${data.label}.`);
    return true;
  }

  function addPiece(data: DiagramFlowNode["data"]): boolean {
    if (nodes.length >= MAX_PIECES) {
      setRefused(`That's the most that fits: ${MAX_PIECES} pieces.`);
      return false;
    }
    const position = placeAt(nodes.length);
    setNodes((all) => [...all, { id: freshId(data.label, all), type: "diagram", position, data }]);
    say(`Added ${data.label}.`);
    // After the new piece has been measured.
    setTimeout(() => void flow.fitView({ padding: 0.2, maxZoom: 1 }), 50);
    return true;
  }

  /** Whether there's another arrow like it. */
  function isThere({ source, target, sourceColumn, targetColumn }: Arrow, except?: string): boolean {
    const there = edges.some((edge) => edge.id !== except && edge.source === source && edge.target === target && edge.data?.sourceColumn === sourceColumn && edge.data?.targetColumn === targetColumn);
    if (there) setRefused("That arrow is already there.");
    return there;
  }

  function changeArrow(id: string, next: Arrow): boolean {
    if (isThere(next, id)) return false;
    setEdges((all) => all.map((edge) => (edge.id === id ? { ...toFlowEdge({ ...next, id }), selected: edge.selected } : edge)));
    say(`Changed the arrow from ${nameOf(next.source)} to ${nameOf(next.target)}.`);
    return true;
  }

  function addArrow({ source, target, sourceColumn, targetColumn, bothWays, label: text }: Arrow): boolean {
    if (source === target || isThere({ source, target, sourceColumn, targetColumn })) return false;
    if (edges.length >= MAX_ARROWS) {
      setRefused(`That's the most that fits: ${MAX_ARROWS} arrows.`);
      return false;
    }
    setEdges((all) => [...all, toFlowEdge({ id: freshId(`${source} to ${target}`, all), source, target, sourceColumn, targetColumn, bothWays, label: text })]);
    say(`Added an arrow from ${nameOf(source)} to ${nameOf(target)}.`);
    return true;
  }

  function put(diagram: Diagram, text: string) {
    const next = toFlow(onGrid(diagram));
    setNodes(next.nodes);
    setEdges(next.edges);
    say(text);
    setTimeout(() => void flow.fitView({ padding: 0.2, maxZoom: 1 }), 50);
  }

  /** Puts in a whole drawing, from what they described or from Undo in the chat. */
  function replaceWith(diagram: Diagram, text: string) {
    put(diagram, text);
    setPicked(null);
  }

  /** What they moved since stays where they put it, and a form that's open stays open. */
  function undoRemove(before: Diagram) {
    put(putBack(before, fromFlow(nodes, edges)), "It's back in the drawing.");
    select(picked);
    toList(nodes.length);
  }

  useEffect(() => {
    onReady?.(replaceWith);
  });

  function removePiece(id: string) {
    say(`Removed ${nameOf(id)}.`, fromFlow(nodes, edges));
    setNodes((all) => all.filter((node) => node.id !== id));
    setEdges((all) => all.filter((edge) => edge.source !== id && edge.target !== id));
  }

  function removeArrow(id: string, name: string) {
    setEdges((all) => all.filter((edge) => edge.id !== id));
    say(`Removed the arrow ${name}.`, fromFlow(nodes, edges));
  }

  /** What an arrow connects, without a column that has been taken out of its table since, like the drawing itself. */
  function arrowName(edge: Edge): string {
    const end = (id: string, column: unknown) => (typeof column === "string" && nodes.find((node) => node.id === id)?.data.columns?.includes(column) ? `${nameOf(id)}.${column}` : nameOf(id));
    return `${end(edge.source, edge.data?.sourceColumn)} ${edge.data?.bothWays ? "and" : "to"} ${end(edge.target, edge.data?.targetColumn)}`;
  }

  const opened = (remove: () => void): Opened => ({
    settle,
    picked: picked!,
    onClose: close,
    onDone: () => {
      select(null);
      close();
    },
    onRemove: () => {
      remove();
      close();
    },
  });
  const rowButton = (does: string, name: string, icon: ReactNode, onClick: () => void) => (
    <Button type="button" size="sm" variant="ghost" onClick={onClick}>
      {icon} {/* Next to the drawing there's only room for the icons. */}
      <span className={cn(onDescribe && "sr-only")}>{does}</span>
      <span className="sr-only"> {name}</span>
    </Button>
  );

  /** Everything that can be done without a mouse. */
  const forms = (
    <>
      {piece && <PieceForm key={`piece ${piece.id}`} label={label} kinds={kinds} editing={piece} opened={opened(() => removePiece(piece.id))} onSubmit={(data) => changePiece(piece.id, data)} />}
      {arrow && <ArrowForm key={`arrow ${arrow.id}`} drawing={label} nodes={nodes} editing={fromFlow(nodes, [arrow]).edges[0]!} opened={opened(() => removeArrow(arrow.id, arrowName(arrow)))} onSubmit={(next) => changeArrow(arrow.id, next)} />}
      {/* Hidden and not gone, so what they were adding is still there after. */}
      <div hidden={Boolean(piece ?? arrow)} className={cn("grid gap-4", !onDescribe && "md:grid-cols-2")}>
        <PieceForm label={label} kinds={kinds} onSubmit={addPiece} />
        <ArrowForm drawing={label} nodes={nodes} onSubmit={addArrow} />
      </div>
      {nodes.length > 0 && (
        <ul ref={list} tabIndex={-1} className="divide-y divide-border rounded-lg border border-border outline-none" aria-label="Everything in the diagram">
          {nodes.map((node) => (
            <li key={node.id} className="flex items-center gap-2 px-4 py-2">
              <span className="min-w-0 flex-1 break-words">
                <span className="font-medium">{node.data.label}</span>
                <span className="text-sm text-muted-foreground">
                  {" "}
                  {PIECES[node.data.kind].label.toLowerCase()}
                  {node.data.kind === "table" && `, ${node.data.columns?.length ?? 0} ${node.data.columns?.length === 1 ? "column" : "columns"}`}
                </span>
              </span>
              {rowButton("Change", node.data.label, <Pencil aria-hidden="true" />, () => open({ type: "piece", id: node.id, focus: true }))}
              {rowButton("Remove", node.data.label, <Trash2 aria-hidden="true" />, () => {
                removePiece(node.id);
                toList(nodes.length - 1);
              })}
            </li>
          ))}
          {edges.map((edge) => {
            const name = arrowName(edge);
            return (
              <li key={edge.id} className="flex items-center gap-2 px-4 py-2">
                <span className="min-w-0 flex-1 break-words">
                  <span className="font-medium">{name}</span>
                  <span className="text-sm text-muted-foreground"> arrow{typeof edge.label === "string" && edge.label ? `, “${edge.label}”` : ""}</span>
                </span>
                {rowButton("Change", `the arrow ${name}`, <Pencil aria-hidden="true" />, () => open({ type: "arrow", id: edge.id, focus: true }))}
                {rowButton("Remove", `the arrow ${name}`, <Trash2 aria-hidden="true" />, () => {
                  removeArrow(edge.id, name);
                  toList(nodes.length);
                })}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );

  return (
    <div className="grid gap-4">
      <div className={cn("grid gap-4", onDescribe && "lg:h-144 lg:grid-cols-[22rem_minmax(0,1fr)]")}>
        {onDescribe && (
          <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 min-w-0 flex-col gap-2">
            <TabsList className="w-fit" aria-label={`Ways to draw. ${label}`}>
              <TabsTrigger value="chat">Chat</TabsTrigger>
              <TabsTrigger value="palette">Palette</TabsTrigger>
            </TabsList>
            {/* Both stay on the page, so nothing they typed in one goes when they look at the other. */}
            <TabsContent value="chat" forceMount className="mt-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
              <DescribeDrawing title={title} type={kinds.length > 1 ? "system" : "tables"} diagram={fromFlow(nodes, edges)} kept={keptChat} onAsk={onDescribe} onReplace={replaceWith} />
            </TabsContent>
            <TabsContent value="palette" forceMount className="mt-0 grid min-h-0 flex-1 content-start gap-4 data-[state=inactive]:hidden lg:overflow-y-auto">
              {forms}
            </TabsContent>
          </Tabs>
        )}
        <div
          ref={canvas}
          // A click anywhere in the drawing puts them in it, so the Delete key knows which one they mean.
          tabIndex={-1}
          onKeyDown={deleteWithKey}
          className={cn("ctp-diagram ctp-diagram--edit h-96 overflow-hidden rounded-lg border border-border bg-background outline-none", onDescribe && "lg:h-full", connecting && "ctp-diagram--connecting")}
          role="group"
          aria-label={`${label}. ${onDescribe ? "Say what to draw in the chat next to it, or use the forms under Palette." : onReady ? "Say what to draw in the chat, or use the forms under Palette, below." : "Everything here can also be done with the forms below."}`}
        >
          <ReactFlow
            nodes={nodes}
            edges={drawn}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={({ source, target, sourceHandle, targetHandle }) => addArrow({ source, target, sourceColumn: columnOf(sourceHandle), targetColumn: columnOf(targetHandle) })}
            onConnectStart={() => setConnecting(true)}
            onConnectEnd={() => setConnecting(false)}
            onNodeClick={(event, { id }) => switchTo(event, { type: "piece", id })}
            onEdgeClick={(event, { id }) => switchTo(event, { type: "arrow", id })}
            onNodeDoubleClick={(_event, { id }) => open({ type: "piece", id, focus: hasMouse() })}
            onEdgeDoubleClick={(_event, { id }) => open({ type: "arrow", id, focus: hasMouse() })}
            zoomOnDoubleClick={false}
            onNodeDragStart={(_event, { id }) => picked && picked.id !== id && leave()}
            onPaneClick={leave}
            onDelete={(gone) => say(`Removed ${[...gone.nodes.map(({ data }) => data.label), ...(gone.nodes.length === 0 ? gone.edges.map(({ source, target }) => `the arrow from ${nameOf(source)} to ${nameOf(target)}`) : [])].join(", ")}.`)}
            nodeTypes={diagramNodeTypes}
            edgeTypes={diagramEdgeTypes}
            connectionMode={ConnectionMode.Loose}
            // Right angles while they drag, like the arrow they get.
            connectionLineType={ConnectionLineType.SmoothStep}
            // React Flow would listen on the whole page, and take pieces out of a drawing they aren't in. deleteWithKey is ours.
            deleteKeyCode={null}
            fitView
            fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
            minZoom={0.2}
            snapToGrid
            snapGrid={SNAP}
            preventScrolling={false}
            zoomOnScroll={false}
            proOptions={{ hideAttribution: true }}
          >
            {/* Half a dot, so the corners of the boxes sit on the dots and not between them. */}
            <Background gap={GRID} size={1.5} offset={0.75} />
            <Controls showInteractive={false} fitViewOptions={{ padding: 0.2, maxZoom: 1 }} />
          </ReactFlow>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        Double-click a {kinds.length > 1 ? "piece" : "table"} or an arrow to change it. Drag a {kinds.length > 1 ? "piece" : "table"} to move it, and it snaps to the grid. To draw an arrow, click a {kinds.length > 1 ? "piece" : "table"} once and drag from a dot on it to a dot on another.
        {onDescribe || onReady ? " Palette has forms for all of it." : " The forms do the same without a mouse."}
        {kinds.includes("table") && " An arrow between two tables is dashed until it's on a column."}
      </p>
      {refused && (
        <p role="alert" className="text-sm text-destructive">
          {refused}
        </p>
      )}
      {onDescribe ? tab === "chat" && <DrawingInWords diagram={fromFlow(nodes, edges)} /> : onReady ? <div className="grid gap-4"><h3 className="font-semibold">Palette</h3>{forms}</div> : forms}
      <UndoNote inSight said={said} onUndo={removed && (() => undoRemove(removed))} />
    </div>
  );
}

/** Where fellows draw: tables, or the pieces of a system, with arrows between them. Works with a mouse or with the forms alone. */
export function DiagramEditor(props: DiagramEditorProps) {
  return (
    <ReactFlowProvider>
      <Editor {...props} />
    </ReactFlowProvider>
  );
}
