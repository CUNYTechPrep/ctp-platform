// Changes to a drawing of tables, one at a time. The page uses this to show a
// change before it goes in, and the server to check what Haiku sent.

import { MAX_ARROWS, MAX_PIECES } from "./design-limits";
import type { Diagram } from "./diagram";
import { freshId } from "./fresh-id";

export const CHANGE_KINDS = ["add_table", "add_columns", "rename_table", "rename_column", "remove_table", "remove_columns", "add_arrow", "remove_arrow"] as const;
/** Every change has every field, because that's the shape Haiku fills in. What a kind doesn't use is empty. */
export type TableChange = { do: (typeof CHANGE_KINDS)[number]; table: string; columns: string[]; /** The new name, or where an arrow points. */ to: string; /** What an arrow says. */ label: string };

export const MAX_COLUMNS = 40;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const findTable = (diagram: Diagram, name: string) => diagram.nodes.find(({ data }) => same(data.label, name));
export const hasColumn = (columns: readonly string[], name: string) => columns.some((column) => same(column, name));

/** The first place in the grid with nothing on it, because a fellow may have moved the others. */
function freePlace({ nodes }: Diagram): { x: number; y: number } {
  for (let at = 0; ; at += 1) {
    const place = { x: (at % 3) * 280, y: Math.floor(at / 3) * 190 };
    if (nodes.every(({ position }) => Math.abs(position.x - place.x) >= 240 || Math.abs(position.y - place.y) >= 170)) return place;
  }
}

/** The drawing with one change made, or null when that change can't be made to it. */
export function applyChange(diagram: Diagram, { do: kind, table, columns, to, label }: TableChange): Diagram | null {
  const { nodes, edges } = diagram;
  if (kind === "add_table") {
    if (!table.trim() || findTable(diagram, table) || nodes.length >= MAX_PIECES) return null;
    const data = { label: table.trim(), kind: "table" as const, columns: columns.filter((column, at) => columns.findIndex((other) => same(other, column)) === at).slice(0, MAX_COLUMNS) };
    return { nodes: [...nodes, { id: freshId(table, nodes), position: freePlace(diagram), data }], edges };
  }

  const from = findTable(diagram, table);
  if (!from) return null;
  const now = from.data.columns ?? [];
  const change = (data: Partial<typeof from.data>): Diagram => ({ nodes: nodes.map((node) => (node === from ? { ...node, data: { ...node.data, ...data } } : node)), edges });

  switch (kind) {
    case "add_columns": {
      const fresh = columns.filter((column, at) => !hasColumn(now, column) && columns.findIndex((other) => same(other, column)) === at);
      return fresh.length > 0 && now.length + fresh.length <= MAX_COLUMNS ? change({ columns: [...now, ...fresh] }) : null;
    }
    case "remove_columns":
      return now.some((column) => hasColumn(columns, column)) ? change({ columns: now.filter((column) => !hasColumn(columns, column)) }) : null;
    case "rename_table": {
      const taken = findTable(diagram, to);
      return to.trim() && (!taken || taken === from) ? change({ label: to.trim() }) : null;
    }
    case "rename_column": {
      const old = columns[0] ?? "";
      if (!to.trim() || !hasColumn(now, old) || (hasColumn(now, to) && !same(old, to))) return null;
      return change({ columns: now.map((column) => (same(column, old) ? to.trim() : column)) });
    }
    case "remove_table":
      return { nodes: nodes.filter((node) => node !== from), edges: edges.filter(({ source, target }) => source !== from.id && target !== from.id) };
    case "add_arrow": {
      const target = findTable(diagram, to);
      if (!target || target === from || edges.length >= MAX_ARROWS || edges.some((edge) => edge.source === from.id && edge.target === target.id)) return null;
      return { nodes, edges: [...edges, { id: freshId(`${from.id} to ${target.id}`, edges), source: from.id, target: target.id, ...(label.trim() ? { label: label.trim() } : {}) }] };
    }
    case "remove_arrow": {
      const target = findTable(diagram, to);
      const left = edges.filter((edge) => edge.source !== from.id || edge.target !== target?.id);
      return left.length < edges.length ? { nodes, edges: left } : null;
    }
  }
}

/** Skips what can't be made anymore, for when they changed the drawing by hand meanwhile. */
export const applyChanges = (diagram: Diagram, changes: readonly TableChange[]): Diagram => changes.reduce((now, change) => applyChange(now, change) ?? now, diagram);

/** One change, as a line to read before it goes in. */
export function changeToText({ do: kind, table, columns, to, label }: TableChange): string {
  const list = columns.join(", ");
  switch (kind) {
    case "add_table":
      return `Add the table ${table}${list ? `: ${list}` : ", with no columns yet"}`;
    case "add_columns":
      return `Add to ${table}: ${list}`;
    case "rename_table":
      return `Rename the table ${table} to ${to}`;
    case "rename_column":
      return `In ${table}, rename ${list} to ${to}`;
    case "remove_table":
      return `Remove the table ${table}, and its arrows`;
    case "remove_columns":
      return `Remove from ${table}: ${list}`;
    case "add_arrow":
      return `Add an arrow from ${table} to ${to}${label ? `: “${label}”` : ""}`;
    case "remove_arrow":
      return `Remove the arrow from ${table} to ${to}`;
  }
}
