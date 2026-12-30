"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";

import { DescribeDrawing } from "@/components/homework/describe-drawing";
import type { DiagramEditorProps } from "@/components/homework/diagram-editor";
import { SequenceInWords } from "@/components/homework/diagram-view";
import { SequencePicture } from "@/components/homework/sequence-picture";
import { UndoNote } from "@/components/homework/undo-note";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MAX_ARROWS, MAX_PIECES } from "@/lib/homework/design-limits";
import type { Diagram } from "@/lib/homework/diagram";
import { addSequenceArrow, addTaker, moveTo, removeTaker, renameTaker, type SequenceArrow } from "@/lib/homework/sequence-changes";
import { cn } from "@/lib/utils";

type ArrowValues = { source: string; target: string; label: string; reply: boolean };
/** What they're changing, and what they typed so far. It's kept when they go on to something else. */
type Open = { type: "taker"; id: string; name: string } | ({ type: "arrow"; id: string } & ArrowValues);

const NO_ARROW: ArrowValues = { source: "", target: "", label: "", reply: false };
const FULL = { taker: `That's the most that fits: ${MAX_PIECES}.`, arrow: `That's the most that fits: ${MAX_ARROWS} arrows.` };

function EditButtons({ onClose, onRemove }: { onClose: () => void; onRemove: () => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="submit" size="sm">
        Save
      </Button>
      <Button type="button" size="sm" variant="outline" onClick={onClose}>
        Cancel
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={onRemove}>
        <Trash2 aria-hidden="true" /> Remove
      </Button>
    </div>
  );
}

function ArrowFields({ nodes, values, onChange }: { nodes: Diagram["nodes"]; values: ArrowValues; onChange: (values: ArrowValues) => void }) {
  const id = useId();
  const end = (name: string, key: "source" | "target") => (
    <div className="grid min-w-0 gap-1.5">
      <Label htmlFor={`${id}-${key}`}>{name}</Label>
      <Select value={nodes.some((node) => node.id === values[key]) ? values[key] : ""} onValueChange={(value) => onChange({ ...values, [key]: value })} disabled={nodes.length === 0}>
        <SelectTrigger id={`${id}-${key}`}>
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
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {end("From", "source")}
        {end("To", "target")}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-label`}>What it says (optional)</Label>
        <Input id={`${id}-label`} value={values.label} maxLength={80} autoComplete="off" onChange={(event) => onChange({ ...values, label: event.target.value })} />
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id={`${id}-reply`} checked={values.reply} onCheckedChange={(checked) => onChange({ ...values, reply: checked === true })} />
        <Label htmlFor={`${id}-reply`}>It&apos;s a reply (dashed)</Label>
      </div>
    </>
  );
}

const FORM = "grid content-start gap-3 rounded-lg border border-border p-4";

/** Where fellows draw what happens in order. The picture shows it, and the chat or the forms change it, so all of it works with a keyboard and on a phone. */
export function SequenceEditor({ initial, label, title = label, onChange, onDescribe, keptChat, onReady }: Omit<DiagramEditorProps, "kinds">) {
  const id = useId();
  const [diagram, setDiagram] = useState<Diagram>(() => ({ ...initial, type: "sequence" }));
  const { nodes, edges } = diagram;
  const [open, setOpen] = useState<Open | null>(null);
  const [tab, setTab] = useState("chat");
  const [name, setName] = useState("");
  const [arrow, setArrow] = useState(NO_ARROW);
  const [said, setSaid] = useState("");
  /** The drawing before they took something out, until the next change. */
  const [removed, setRemoved] = useState<Diagram | null>(null);
  /** Why the last thing they tried did nothing. */
  const [refused, setRefused] = useState("");
  const palette = useRef<HTMLDivElement>(null);
  const drawing = useRef<HTMLDivElement>(null);
  /** The buttons to go to after a move, the first one that can be pressed. The drawing when none can, like while they look at the chat. */
  const focusOn = useRef<string[]>([]);

  useEffect(() => {
    if (focusOn.current.length === 0) return;
    const next = focusOn.current.map((key) => palette.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)).find((one) => one && !one.matches(":disabled") && one.getClientRects().length > 0);
    focusOn.current = [];
    (next ?? drawing.current)?.focus();
  });

  const nameOf = (one: string) => nodes.find((node) => node.id === one)?.data.label ?? one;
  const arrowName = ({ source, target }: Pick<SequenceArrow, "source" | "target">) => `${nameOf(source)} to ${source === target ? "itself" : nameOf(target)}`;

  function put(next: Diagram, text: string, before: Diagram | null = null) {
    setDiagram(next);
    setRemoved(before);
    onChange(next);
    setSaid(text);
    setRefused("");
  }
  function replaceWith(next: Diagram, text: string) {
    setOpen(null);
    put({ ...next, type: "sequence" }, text);
  }
  useEffect(() => {
    onReady?.(replaceWith);
  });

  /** The diagram with what's typed in the open form, or null when that can't be kept. */
  function settled(): Diagram | null {
    if (!open) return diagram;
    if (open.type === "taker") {
      const next = renameTaker(diagram, open.id, open.name);
      if (!next) setRefused(open.name.trim() ? `There's already one called ${open.name.trim()}.` : "It needs a name.");
      return next;
    }
    const { source, target, label: text, reply } = open;
    return { ...diagram, edges: edges.map((edge) => (edge.id === open.id ? { id: edge.id, source, target, ...(text.trim() ? { label: text.trim() } : {}), ...(reply ? { reply: true } : {}) } : edge)) };
  }

  function pick(type: Open["type"], one: string) {
    if (open?.type === type && open.id === one) return;
    const next = settled();
    if (!next) return;
    if (JSON.stringify(next) !== JSON.stringify(diagram)) put(next, "Changed.");
    const node = next.nodes.find((some) => some.id === one);
    const edge = next.edges.find((some) => some.id === one);
    if (type === "taker" && node) setOpen({ type, id: one, name: node.data.label });
    if (type === "arrow" && edge) setOpen({ type, id: one, source: edge.source, target: edge.target, label: edge.label ?? "", reply: edge.reply ?? false });
    setRefused("");
    setTab("palette");
    focusOn.current = ["form"];
  }
  /** Back to the list, on the button that opened it. */
  function close() {
    if (open) focusOn.current = [`${open.id} change`];
    setOpen(null);
    setRefused("");
  }
  function save(event: FormEvent) {
    event.preventDefault();
    const next = settled();
    if (!next || !open) return;
    put(next, open.type === "taker" ? `Changed ${open.name.trim()}.` : `Changed the arrow ${arrowName(open)}.`);
    close();
  }

  function addName(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    const next = addTaker(diagram, name);
    if (!next) return setRefused(nodes.length >= MAX_PIECES ? FULL.taker : `There's already one called ${name.trim()}.`);
    put(next, `Added ${name.trim()}.`);
    setName("");
  }
  function addArrow(event: FormEvent) {
    event.preventDefault();
    const next = addSequenceArrow(diagram, arrow);
    if (!next) return setRefused(FULL.arrow);
    put(next, `Added arrow ${next.edges.length}, from ${arrowName(arrow)}.`);
    setArrow(NO_ARROW);
  }

  function removeName(one: string) {
    put(removeTaker(diagram, one), `Removed ${nameOf(one)}${edges.some(({ source, target }) => source === one || target === one) ? ", and its arrows" : ""}.`, diagram);
    setOpen(null);
    focusOn.current = ["list"];
  }
  function removeArrow(one: string) {
    put({ ...diagram, edges: edges.filter((edge) => edge.id !== one) }, `Removed arrow ${edges.findIndex((edge) => edge.id === one) + 1}.`, diagram);
    setOpen(null);
    focusOn.current = ["list"];
  }
  function undoRemove(before: Diagram) {
    put(before, "It's back in the drawing.");
    focusOn.current = ["list"];
  }
  function moveName(at: number, to: number) {
    put({ ...diagram, nodes: moveTo(nodes, at, to) }, `${nodes[at]!.data.label} is number ${to + 1} from the left now.`);
    focusOn.current = to > at ? [`${nodes[at]!.id} down`, `${nodes[at]!.id} up`] : [`${nodes[at]!.id} up`, `${nodes[at]!.id} down`];
  }
  function moveArrow(at: number, to: number) {
    put({ ...diagram, edges: moveTo(edges, at, to) }, `The arrow ${arrowName(edges[at]!)} is number ${to + 1} now.`);
    focusOn.current = to > at ? [`${edges[at]!.id} down`, `${edges[at]!.id} up`] : [`${edges[at]!.id} up`, `${edges[at]!.id} down`];
  }

  const rowButton = (key: string, does: string, icon: ReactNode, onClick: () => void, disabled = false) => (
    <Button type="button" size="icon" variant="ghost" className="size-8 shrink-0" data-key={key} aria-label={does} disabled={disabled} onClick={onClick}>
      {icon}
    </Button>
  );
  const canAdd = nodes.some((node) => node.id === arrow.source) && nodes.some((node) => node.id === arrow.target);

  const forms = (
    <div ref={palette} className="grid min-w-0 content-start gap-4">
      {open?.type === "taker" && (
        <form onSubmit={save} className={FORM} aria-label={`Change ${nameOf(open.id)}. ${label}`}>
          <p className="font-semibold break-words">Change {nameOf(open.id)}</p>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-rename`}>Name</Label>
            <Input id={`${id}-rename`} data-key="form" value={open.name} maxLength={80} autoComplete="off" onChange={(event) => setOpen({ ...open, name: event.target.value })} />
          </div>
          <EditButtons onClose={close} onRemove={() => removeName(open.id)} />
        </form>
      )}
      {open?.type === "arrow" && (
        <form onSubmit={save} className={FORM} aria-label={`Change arrow ${edges.findIndex((edge) => edge.id === open.id) + 1}. ${label}`}>
          <p data-key="form" tabIndex={-1} className="font-semibold break-words outline-none">
            Change arrow {edges.findIndex((edge) => edge.id === open.id) + 1}
          </p>
          <ArrowFields nodes={nodes} values={open} onChange={(values) => setOpen({ ...open, ...values })} />
          <EditButtons onClose={close} onRemove={() => removeArrow(open.id)} />
        </form>
      )}
      {/* Hidden and not gone, so what they were adding is still there after. */}
      <div hidden={open !== null} className={cn("grid gap-4", !onDescribe && "md:grid-cols-2")}>
        <form onSubmit={addName} className={FORM} aria-label={`Add who takes part. ${label}`}>
          <p className="font-semibold">Add who takes part</p>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-name`}>A person, a page, a server…</Label>
            <Input id={`${id}-name`} value={name} maxLength={80} autoComplete="off" onChange={(event) => setName(event.target.value)} />
          </div>
          <Button type="submit" size="sm" className="w-fit" disabled={!name.trim()}>
            <Plus aria-hidden="true" /> Add
          </Button>
        </form>
        <form onSubmit={addArrow} className={FORM} aria-label={`Add what happens next. ${label}`}>
          <p className="font-semibold">Add what happens next</p>
          <ArrowFields nodes={nodes} values={arrow} onChange={setArrow} />
          <Button type="submit" size="sm" className="w-fit" disabled={!canAdd}>
            <Plus aria-hidden="true" /> Add arrow
          </Button>
        </form>
      </div>
      {refused && (
        <p role="alert" className="text-sm break-words text-destructive">
          {refused}
        </p>
      )}
      {nodes.length > 0 && (
        <div data-key="list" tabIndex={-1} className="grid gap-4 outline-none">
          <div className="grid gap-1.5">
            <p className="text-sm font-semibold">Who takes part, from left to right</p>
            <ol aria-label={`Who takes part. ${label}`} className="divide-y divide-border rounded-lg border border-border">
              {nodes.map((node, at) => (
                <li key={node.id} className="flex items-center gap-1 px-3 py-1.5">
                  <span className="min-w-0 flex-1 font-medium break-words">{node.data.label}</span>
                  {rowButton(`${node.id} up`, `Move ${node.data.label} to the left`, <ArrowLeft aria-hidden="true" />, () => moveName(at, at - 1), at === 0)}
                  {rowButton(`${node.id} down`, `Move ${node.data.label} to the right`, <ArrowRight aria-hidden="true" />, () => moveName(at, at + 1), at === nodes.length - 1)}
                  {rowButton(`${node.id} change`, `Change ${node.data.label}`, <Pencil aria-hidden="true" />, () => pick("taker", node.id))}
                  {rowButton(`${node.id} remove`, `Remove ${node.data.label}`, <Trash2 aria-hidden="true" />, () => removeName(node.id))}
                </li>
              ))}
            </ol>
          </div>
          {edges.length > 0 && (
            <div className="grid gap-1.5">
              <p className="text-sm font-semibold">What happens, in order</p>
              <ol aria-label={`What happens, in order. ${label}`} className="divide-y divide-border rounded-lg border border-border">
                {edges.map((edge, at) => (
                  <li key={edge.id} className="flex items-center gap-1 px-3 py-1.5">
                    <span className="min-w-0 flex-1 text-sm break-words">
                      <span className="font-medium">
                        {at + 1}. {arrowName(edge)}
                      </span>
                      <span className="text-muted-foreground">
                        {edge.reply && ", a reply"}
                        {edge.label && `, “${edge.label}”`}
                      </span>
                    </span>
                    {rowButton(`${edge.id} up`, `Move arrow ${at + 1} up`, <ArrowUp aria-hidden="true" />, () => moveArrow(at, at - 1), at === 0)}
                    {rowButton(`${edge.id} down`, `Move arrow ${at + 1} down`, <ArrowDown aria-hidden="true" />, () => moveArrow(at, at + 1), at === edges.length - 1)}
                    {rowButton(`${edge.id} change`, `Change arrow ${at + 1}`, <Pencil aria-hidden="true" />, () => pick("arrow", edge.id))}
                    {rowButton(`${edge.id} remove`, `Remove arrow ${at + 1}`, <Trash2 aria-hidden="true" />, () => removeArrow(edge.id))}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="grid min-w-0 gap-4">
      <div className={cn("grid min-w-0 gap-4", onDescribe && "lg:h-144 lg:grid-cols-[22rem_minmax(0,1fr)]")}>
        {onDescribe && (
          <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 min-w-0 flex-col gap-2">
            <TabsList className="w-fit" aria-label={`Ways to draw. ${label}`}>
              <TabsTrigger value="chat">Chat</TabsTrigger>
              <TabsTrigger value="palette">Palette</TabsTrigger>
            </TabsList>
            {/* Both stay on the page, so nothing they typed in one goes when they look at the other. */}
            <TabsContent value="chat" forceMount className="mt-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
              <DescribeDrawing title={title} type="sequence" diagram={diagram} kept={keptChat} onAsk={onDescribe} onReplace={replaceWith} />
            </TabsContent>
            <TabsContent value="palette" forceMount className="mt-0 min-h-0 flex-1 data-[state=inactive]:hidden lg:overflow-y-auto">
              {forms}
            </TabsContent>
          </Tabs>
        )}
        <div ref={drawing} role="group" aria-label={label} tabIndex={0} className={cn("max-h-144 min-h-56 min-w-0 overflow-auto rounded-lg border border-border bg-background", onDescribe && "lg:h-full")}>
          <SequencePicture diagram={diagram} picked={open} onPick={({ type, id: one }) => pick(type, one)} />
          <SequenceInWords diagram={diagram} />
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        What happens first is at the top. Click a name or an arrow to change it. {onDescribe || onReady ? "Palette has forms for all of it, and buttons to change the order." : "The buttons in the lists change the order."}
      </p>
      {onReady && !onDescribe ? (
        <div className="grid gap-4">
          <h3 className="font-semibold">Palette</h3>
          {forms}
        </div>
      ) : (
        !onDescribe && forms
      )}
      <UndoNote inSight said={said} onUndo={removed && (() => undoRemove(removed))} />
    </div>
  );
}
