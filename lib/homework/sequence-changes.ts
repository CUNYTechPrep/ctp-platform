// Changes to a sequence diagram, one at a time. Who takes part is in the order of the nodes, from left to
// right, and what goes between them is in the order of the edges, from top to bottom. Places on a page don't count.

import { MAX_ARROWS, MAX_PIECES } from "./design-limits";
import type { Diagram } from "./diagram";
import { freshId } from "./fresh-id";
import type { TableChange } from "./table-changes";

export type SequenceArrow = Diagram["edges"][number];

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const named = ({ nodes }: Diagram, name: string) => nodes.find(({ data }) => same(data.label, name));
/** One moved to another place in a list. Places count from 0. */
export function moveTo<T>(list: readonly T[], from: number, to: number): T[] {
  const rest = list.filter((_, at) => at !== from);
  return [...rest.slice(0, to), list[from]!, ...rest.slice(to)];
}

/** A new one goes at the right end. Null when the name is taken or there's no room. */
export function addTaker(diagram: Diagram, name: string): Diagram | null {
  if (!name.trim() || named(diagram, name) || diagram.nodes.length >= MAX_PIECES) return null;
  return { ...diagram, nodes: [...diagram.nodes, { id: freshId(name, diagram.nodes), position: { x: 0, y: 0 }, data: { label: name.trim(), kind: "box" } }] };
}

export function renameTaker(diagram: Diagram, id: string, name: string): Diagram | null {
  const taken = named(diagram, name);
  if (!name.trim() || (taken && taken.id !== id)) return null;
  return { ...diagram, nodes: diagram.nodes.map((node) => (node.id === id ? { ...node, data: { ...node.data, label: name.trim() } } : node)) };
}

/** Its arrows go too. */
export const removeTaker = (diagram: Diagram, id: string): Diagram => ({ ...diagram, nodes: diagram.nodes.filter((node) => node.id !== id), edges: diagram.edges.filter(({ source, target }) => source !== id && target !== id) });

/** Two arrows can be the same here, because things happen again. `at` is its place, or the end without one. */
export function addSequenceArrow(diagram: Diagram, { source, target, label = "", reply = false }: Pick<SequenceArrow, "source" | "target" | "label" | "reply">, at = diagram.edges.length): Diagram | null {
  if (diagram.edges.length >= MAX_ARROWS) return null;
  const arrow = { id: freshId(`${source} to ${target}`, diagram.edges), source, target, ...(label.trim() ? { label: label.trim() } : {}), ...(reply ? { reply: true } : {}) };
  return { ...diagram, edges: [...diagram.edges.slice(0, at), arrow, ...diagram.edges.slice(at)] };
}

/** The place of the arrow a change is about, from 0, or -1. The number has to go with the names. Without a number, there has to be only one between the two. */
export function arrowAt(diagram: Diagram, { table, to, number }: Pick<TableChange, "table" | "to" | "number">): number {
  const [from, target] = [named(diagram, table), named(diagram, to)];
  const fits = ({ source, target: end }: SequenceArrow) => source === from?.id && end === target?.id;
  if (number !== undefined) return diagram.edges[number - 1] && fits(diagram.edges[number - 1]!) ? number - 1 : -1;
  return diagram.edges.filter(fits).length === 1 ? diagram.edges.findIndex(fits) : -1;
}

/** The diagram with one change made, or null when that change can't be made to it. */
export function applyToSequence(diagram: Diagram, change: TableChange): Diagram | null {
  const { do: kind, table, to, label, number, new_number, reply } = change;
  if (kind === "add_piece") return addTaker(diagram, table);
  const from = named(diagram, table);
  if (!from) return null;
  if (kind === "rename_piece") return renameTaker(diagram, from.id, to);
  if (kind === "remove_piece") return removeTaker(diagram, from.id);
  if (kind === "add_arrow") {
    const target = named(diagram, to);
    return target ? addSequenceArrow(diagram, { source: from.id, target: target.id, label, reply }, number === undefined ? undefined : number - 1) : null;
  }
  const at = arrowAt(diagram, change);
  const arrow = diagram.edges[at];
  if (!arrow) return null;
  if (kind === "remove_arrow") return { ...diagram, edges: diagram.edges.filter((edge) => edge !== arrow) };
  if (kind === "move_arrow") return new_number === undefined || new_number === at + 1 || new_number > diagram.edges.length ? null : { ...diagram, edges: moveTo(diagram.edges, at, new_number - 1) };
  if (kind === "change_arrow") {
    const next = { ...arrow, ...(label.trim() ? { label: label.trim() } : {}), ...(reply ? { reply: true } : {}) };
    return next.label === arrow.label && next.reply === arrow.reply ? null : { ...diagram, edges: diagram.edges.map((edge) => (edge === arrow ? next : edge)) };
  }
  return null;
}
