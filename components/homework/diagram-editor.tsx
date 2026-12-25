"use client";

import "@xyflow/react/dist/base.css";
import "./diagram.css";

import { ConnectionMode, Controls, ReactFlow, ReactFlowProvider, useEdgesState, useNodesState, useReactFlow, type Edge } from "@xyflow/react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";

import { DescribeDrawing, type AskToDraw } from "@/components/homework/describe-drawing";
import { diagramNodeTypes, type DiagramFlowNode } from "@/components/homework/diagram-node";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MAX_ARROWS, MAX_PIECES } from "@/lib/homework/design-limits";
import type { Diagram, DiagramKind } from "@/lib/homework/diagram";
import { fromFlow, onNearestSides, toFlow, toFlowEdge } from "@/lib/homework/diagram-flow";
import { PIECES } from "@/lib/homework/diagram-pieces";
import { freshId } from "@/lib/homework/fresh-id";
import { cn } from "@/lib/utils";

export type DiagramEditorProps = {
  initial: Diagram;
  /** The pieces this exercise uses, in the order of the buttons. */
  kinds: DiagramKind[];
  /** Names the drawing for screen readers. */
  label: string;
  onChange: (diagram: Diagram) => void;
  /** Draws what they describe. Left out where that isn't offered. */
  onDescribe?: AskToDraw;
};

/** One column on each line. Blank lines and repeats are dropped. */
const toColumns = (text: string) => [...new Set(text.split("\n").map((line) => line.trim().slice(0, 80)).filter(Boolean))].slice(0, 40);

function PieceForm({ kinds, editing, onSubmit, onCancel }: { kinds: DiagramKind[]; editing: DiagramFlowNode | null; onSubmit: (piece: DiagramFlowNode["data"]) => boolean; onCancel: () => void }) {
  const id = useId();
  const [kind, setKind] = useState<DiagramKind>(editing?.data.kind ?? kinds[0]!);
  const [name, setName] = useState(editing?.data.label ?? "");
  const [columns, setColumns] = useState((editing?.data.columns ?? []).join("\n"));
  const nameBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) nameBox.current?.focus();
  }, [editing]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const label = name.trim();
    if (!label) return;
    const added = onSubmit({ label, kind, ...(kind === "table" ? { columns: toColumns(columns) } : {}) });
    if (editing || !added) return;
    setName("");
    setColumns("");
    nameBox.current?.focus();
  }

  const title = editing ? `Change ${editing.data.label}` : kinds.length === 1 ? `Add a ${PIECES[kinds[0]!].label.toLowerCase()}` : "Add a piece";
  return (
    <form onSubmit={submit} className="grid content-start gap-3 rounded-lg border border-border p-4" aria-label={title}>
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
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-columns`}>Columns, one on each line</Label>
          <Textarea id={`${id}-columns`} rows={4} className="font-mono" value={columns} spellCheck={false} onChange={(event) => setColumns(event.target.value)} />
        </div>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={!name.trim()}>
          {editing ? "Save" : (
            <>
              <Plus aria-hidden="true" /> Add
            </>
          )}
        </Button>
        {editing && (
          <Button type="button" size="sm" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

function ArrowForm({ nodes, onAdd }: { nodes: DiagramFlowNode[]; onAdd: (arrow: Omit<Diagram["edges"][number], "id">) => boolean }) {
  const id = useId();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [label, setLabel] = useState("");
  const [bothWays, setBothWays] = useState(false);
  const has = (value: string) => nodes.some((node) => node.id === value);
  const ready = has(from) && has(to) && from !== to;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    if (!onAdd({ source: from, target: to, bothWays, label: label.trim() || undefined })) return;
    setTo("");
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

  return (
    <form onSubmit={submit} className="grid content-start gap-3 rounded-lg border border-border p-4" aria-label="Add an arrow">
      <p className="font-semibold">Add an arrow</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {picker("From", from, setFrom)}
        {picker("To", to, setTo)}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-label`}>What it says (optional)</Label>
        <Input id={`${id}-label`} value={label} maxLength={80} autoComplete="off" onChange={(event) => setLabel(event.target.value)} />
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id={`${id}-both`} checked={bothWays} onCheckedChange={(checked) => setBothWays(checked === true)} />
        <Label htmlFor={`${id}-both`}>It goes both ways</Label>
      </div>
      <Button type="submit" size="sm" className="w-fit" disabled={!ready}>
        <Plus aria-hidden="true" /> Add arrow
      </Button>
    </form>
  );
}

function Editor({ initial, kinds, label, onChange, onDescribe }: DiagramEditorProps) {
  const [start] = useState(() => toFlow(initial));
  const [nodes, setNodes, onNodesChange] = useNodesState<DiagramFlowNode>(start.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(start.edges);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  /** Why the last thing they tried did nothing. */
  const [refused, setRefused] = useState("");
  const say = (text: string) => {
    setSaid(text);
    setRefused("");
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

  // The nearest sides change when a box moves, by mouse or by keyboard.
  const drawn = useMemo(() => onNearestSides(edges, nodes), [edges, nodes]);
  const editing = nodes.find((node) => node.id === editingId) ?? null;
  const nameOf = (id: string) => nodes.find((node) => node.id === id)?.data.label ?? id;

  // These two say whether it worked, so a form only empties when it did.
  function savePiece(data: DiagramFlowNode["data"]): boolean {
    if (editing) {
      setNodes((all) => all.map((node) => (node.id === editing.id ? { ...node, data } : node)));
      setEditingId(null);
      say(`Changed ${data.label}.`);
      return true;
    }
    if (nodes.length >= MAX_PIECES) {
      setRefused(`That's the most that fits: ${MAX_PIECES} pieces.`);
      return false;
    }
    const at = nodes.length;
    const position = { x: (at % 3) * 280, y: Math.floor(at / 3) * 190 };
    setNodes((all) => [...all, { id: freshId(data.label, all), type: "diagram", position, data }]);
    say(`Added ${data.label}.`);
    // After the new piece has been measured.
    setTimeout(() => void flow.fitView({ padding: 0.2, maxZoom: 1 }), 50);
    return true;
  }

  function addArrow({ source, target, bothWays, label: text }: Omit<Diagram["edges"][number], "id">): boolean {
    if (source === target) return false;
    if (edges.some((edge) => edge.source === source && edge.target === target)) {
      setRefused("That arrow is already there.");
      return false;
    }
    if (edges.length >= MAX_ARROWS) {
      setRefused(`That's the most that fits: ${MAX_ARROWS} arrows.`);
      return false;
    }
    setEdges((all) => [...all, toFlowEdge({ id: freshId(`${source} to ${target}`, all), source, target, bothWays, label: text })]);
    say(`Added an arrow from ${nameOf(source)} to ${nameOf(target)}.`);
    return true;
  }

  /** Puts in a whole drawing, from what they described or from Undo. */
  function replaceWith(diagram: Diagram, text: string) {
    const next = toFlow(diagram);
    setNodes(next.nodes);
    setEdges(next.edges);
    setEditingId(null);
    say(text);
    setTimeout(() => void flow.fitView({ padding: 0.2, maxZoom: 1 }), 50);
  }

  function removePiece(id: string) {
    say(`Removed ${nameOf(id)}.`);
    setNodes((all) => all.filter((node) => node.id !== id));
    setEdges((all) => all.filter((edge) => edge.source !== id && edge.target !== id));
    if (editingId === id) setEditingId(null);
  }

  return (
    <div className="grid gap-4">
      <div className={cn("grid gap-4", onDescribe && "lg:h-144 lg:grid-cols-[minmax(0,1fr)_22rem]")}>
        <div className={cn("ctp-diagram h-96 overflow-hidden rounded-lg border border-border bg-background", onDescribe && "lg:h-full")} role="group" aria-label={`${label}. Everything here can also be done with the forms below.`}>
          <ReactFlow
            nodes={nodes}
            edges={drawn}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={({ source, target }) => addArrow({ source, target })}
            onNodeDoubleClick={(_event, node) => setEditingId(node.id)}
            onDelete={(gone) => say(`Removed ${[...gone.nodes.map(({ data }) => data.label), ...(gone.nodes.length === 0 ? gone.edges.map(({ source, target }) => `the arrow from ${nameOf(source)} to ${nameOf(target)}`) : [])].join(", ")}.`)}
            nodeTypes={diagramNodeTypes}
            connectionMode={ConnectionMode.Loose}
            deleteKeyCode={["Backspace", "Delete"]}
            fitView
            fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
            minZoom={0.2}
            preventScrolling={false}
            zoomOnScroll={false}
            proOptions={{ hideAttribution: true }}
          >
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
        {onDescribe && <DescribeDrawing diagram={fromFlow(nodes, edges)} onAsk={onDescribe} onReplace={replaceWith} />}
      </div>
      <p className="text-sm text-muted-foreground">Drag a box to move it. Drag from a dot on one box to another to draw an arrow. The forms do the same without a mouse.</p>
      {refused && (
        <p role="alert" className="text-sm text-destructive">
          {refused}
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <PieceForm key={editing?.id ?? "new"} kinds={kinds} editing={editing} onSubmit={savePiece} onCancel={() => setEditingId(null)} />
        <ArrowForm nodes={nodes} onAdd={addArrow} />
      </div>
      {nodes.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border" aria-label="Everything in the diagram">
          {nodes.map((node) => (
            <li key={node.id} className="flex items-center gap-2 px-4 py-2">
              <span className="min-w-0 flex-1">
                <span className="font-medium">{node.data.label}</span>
                <span className="text-sm text-muted-foreground">
                  {" "}
                  {PIECES[node.data.kind].label.toLowerCase()}
                  {node.data.kind === "table" && `, ${node.data.columns?.length ?? 0} ${node.data.columns?.length === 1 ? "column" : "columns"}`}
                </span>
              </span>
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditingId(node.id)}>
                <Pencil aria-hidden="true" /> Change<span className="sr-only"> {node.data.label}</span>
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => removePiece(node.id)}>
                <Trash2 aria-hidden="true" /> Remove<span className="sr-only"> {node.data.label}</span>
              </Button>
            </li>
          ))}
          {edges.map((edge) => {
            const name = `${nameOf(edge.source)} ${edge.data?.bothWays ? "and" : "to"} ${nameOf(edge.target)}`;
            return (
              <li key={edge.id} className="flex items-center gap-2 px-4 py-2">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{name}</span>
                  <span className="text-sm text-muted-foreground"> arrow{typeof edge.label === "string" && edge.label ? `, “${edge.label}”` : ""}</span>
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEdges((all) => all.filter(({ id }) => id !== edge.id));
                    say(`Removed the arrow ${name}.`);
                  }}
                >
                  <Trash2 aria-hidden="true" /> Remove<span className="sr-only"> the arrow {name}</span>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <p role="status" className="sr-only">
        {said}
      </p>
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
