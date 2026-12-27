// Changes to a drawing, one at a time. The page uses this to show a
// change before it goes in, and the server to check what Haiku sent.

import { MAX_ARROWS, MAX_PIECES } from "./design-limits";
import type { Diagram, DiagramKind } from "./diagram";
import { placeAt } from "./diagram-grid";
import { freshId } from "./fresh-id";
import { applyToSequence } from "./sequence-changes";

export const CHANGE_KINDS = ["add_table", "add_columns", "rename_table", "rename_column", "remove_table", "remove_columns", "set_primary_key", "remove_primary_key", "add_arrow", "remove_arrow"] as const;
/** What a system has besides tables. */
export const PIECE_KINDS = ["box", "browser", "server", "database", "cache", "queue", "load-balancer", "file-storage", "outside-service"] as const satisfies readonly DiagramKind[];
export type PieceKind = (typeof PIECE_KINDS)[number];
/** A drawing of a system can have tables too. */
export const SYSTEM_CHANGE_KINDS = [...CHANGE_KINDS, "add_piece", "change_kind", "rename_piece", "remove_piece"] as const;
/** What a sequence can have. Its arrows go by their number, because the same one can be there twice. */
export const SEQUENCE_CHANGE_KINDS = ["add_piece", "rename_piece", "remove_piece", "add_arrow", "change_arrow", "move_arrow", "remove_arrow"] as const;
/** Every change has every field, because that's the shape Haiku fills in. What a kind doesn't use is empty. */
export type TableChange = { do: (typeof SYSTEM_CHANGE_KINDS)[number] | (typeof SEQUENCE_CHANGE_KINDS)[number]; /** The table or the piece it is about. */ table: string; columns: string[]; /** The new name, or where an arrow points. */ to: string; /** What an arrow says. */ label: string; /** The columns an arrow connects. */ from_column: string; to_column: string; /** Only for a system. */ piece?: PieceKind; both_ways?: boolean; /** Only for a sequence: which arrow, from 1, or the place a new one gets. */ number?: number; /** The place it moves to. */ new_number?: number; /** An answer coming back. */ reply?: boolean };

export const MAX_COLUMNS = 40;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const findTable = (diagram: Diagram, name: string) => diagram.nodes.find(({ data }) => same(data.label, name));
export const hasColumn = (columns: readonly string[], name: string) => columns.some((column) => same(column, name));

/** The first place with nothing on it, because a fellow may have moved the others. */
function freePlace({ nodes }: Diagram): { x: number; y: number } {
  for (let at = 0; ; at += 1) {
    const place = placeAt(at);
    if (nodes.every(({ position }) => Math.abs(position.x - place.x) >= 240 || Math.abs(position.y - place.y) >= 170)) return place;
  }
}

/** The drawing with one change made, or null when that change can't be made to it. */
export function applyChange(diagram: Diagram, change: TableChange): Diagram | null {
  return diagram.type === "sequence" ? applyToSequence(diagram, change) : applyToPieces(diagram, change);
}

function applyToPieces(diagram: Diagram, { do: kind, table, columns, to, label, from_column, to_column, piece, both_ways }: TableChange): Diagram | null {
  const { nodes, edges } = diagram;
  if (kind === "add_table") {
    if (!table.trim() || findTable(diagram, table) || nodes.length >= MAX_PIECES) return null;
    const data = { label: table.trim(), kind: "table" as const, columns: columns.filter((column, at) => columns.findIndex((other) => same(other, column)) === at).slice(0, MAX_COLUMNS) };
    return { nodes: [...nodes, { id: freshId(table, nodes), position: freePlace(diagram), data }], edges };
  }

  if (kind === "add_piece") {
    if (!table.trim() || !piece || findTable(diagram, table) || nodes.length >= MAX_PIECES) return null;
    return { nodes: [...nodes, { id: freshId(table, nodes), position: freePlace(diagram), data: { label: table.trim(), kind: piece } }], edges };
  }

  const from = findTable(diagram, table);
  if (!from) return null;
  const isTable = from.data.kind === "table";
  const now = from.data.columns ?? [];
  const keys = from.data.keys ?? [];
  /** Without the list when it's empty, the way a table starts. */
  const withKeys = (data: typeof from.data, next: string[]) => {
    const { keys: old, ...rest } = data;
    return next.length > 0 ? { ...rest, keys: next } : old ? rest : data;
  };
  const changeKeys = (next: string[], columnsNow = now): Diagram => ({ nodes: nodes.map((node) => (node === from ? { ...node, data: withKeys({ ...node.data, columns: columnsNow }, next) } : node)), edges });
  type Arrow = Diagram["edges"][number];
  /** Moves the arrows on this table's columns along with them. Undefined takes an arrow off its column, and it stays on the table. */
  const onColumns = (move: (column: string) => string | undefined): Arrow[] =>
    edges.map(({ sourceColumn, targetColumn, ...edge }) => {
      const out = sourceColumn && edge.source === from.id ? move(sourceColumn) : sourceColumn;
      const into = targetColumn && edge.target === from.id ? move(targetColumn) : targetColumn;
      return { ...edge, ...(out ? { sourceColumn: out } : {}), ...(into ? { targetColumn: into } : {}) };
    });
  const change = (data: Partial<typeof from.data>): Diagram => ({ nodes: nodes.map((node) => (node === from ? { ...node, data: { ...node.data, ...data } } : node)), edges });

  switch (kind) {
    case "add_columns": {
      const fresh = columns.filter((column, at) => !hasColumn(now, column) && columns.findIndex((other) => same(other, column)) === at);
      return isTable && fresh.length > 0 && now.length + fresh.length <= MAX_COLUMNS ? change({ columns: [...now, ...fresh] }) : null;
    }
    case "remove_columns":
      return now.some((column) => hasColumn(columns, column)) ? { ...changeKeys(keys.filter((key) => !hasColumn(columns, key)), now.filter((column) => !hasColumn(columns, column))), edges: onColumns((column) => (hasColumn(columns, column) ? undefined : column)) } : null;
    case "change_kind":
      return piece && !isTable && from.data.kind !== piece ? change({ kind: piece }) : null;
    case "rename_piece":
    case "rename_table": {
      const taken = findTable(diagram, to);
      return to.trim() && (!taken || taken === from) ? change({ label: to.trim() }) : null;
    }
    case "rename_column": {
      const old = columns[0] ?? "";
      if (!to.trim() || !hasColumn(now, old) || (hasColumn(now, to) && !same(old, to))) return null;
      const renamed = (column: string) => (same(column, old) ? to.trim() : column);
      return { ...changeKeys(keys.map(renamed), now.map(renamed)), edges: onColumns(renamed) };
    }
    case "set_primary_key": {
      // The whole key at once, so saying another column changes it. A table has one.
      const next = now.filter((column) => hasColumn(columns, column));
      return columns.length > 0 && columns.every((column) => hasColumn(now, column)) && next.join("\n") !== keys.join("\n") ? changeKeys(next) : null;
    }
    case "remove_primary_key":
      return keys.length > 0 ? changeKeys([]) : null;
    case "remove_piece":
    case "remove_table":
      return { nodes: nodes.filter((node) => node !== from), edges: edges.filter(({ source, target }) => source !== from.id && target !== from.id) };
    case "add_arrow": {
      const target = findTable(diagram, to);
      if (!target || target === from) return null;
      const sourceColumn = now.find((column) => same(column, from_column));
      const targetColumn = target.data.columns?.find((column) => same(column, to_column));
      // It said a column that isn't there.
      if ((from_column && !sourceColumn) || (to_column && !targetColumn)) return null;
      const ends = { ...(sourceColumn ? { sourceColumn } : {}), ...(targetColumn ? { targetColumn } : {}) };
      const between = edges.filter((edge) => edge.source === from.id && edge.target === target.id);
      const says = { ...(label.trim() ? { label: label.trim() } : {}), ...(both_ways ? { bothWays: true } : {}) };
      const saysMore = (edge: Arrow) => (says.label !== undefined && says.label !== edge.label) || (both_ways === true && !edge.bothWays);
      // "Make the arrow from pets to owners say belongs to", whatever columns it's on. With two that fit, they have to say which.
      const meant = between.filter((edge) => (!sourceColumn || edge.sourceColumn === sourceColumn) && (!targetColumn || edge.targetColumn === targetColumn));
      if (meant.length === 1 && saysMore(meant[0]!)) return { nodes, edges: edges.map((edge) => (edge === meant[0] ? { ...edge, ...says } : edge)) };
      const exact = between.find((edge) => edge.sourceColumn === sourceColumn && edge.targetColumn === targetColumn);
      if (exact && !saysMore(exact)) return null;
      // Saying which columns puts the arrow that's there on them. A second one is for a second pair of columns.
      const there = exact ?? between.find((edge) => (!edge.sourceColumn || edge.sourceColumn === sourceColumn) && (!edge.targetColumn || edge.targetColumn === targetColumn));
      if (there) return { nodes, edges: edges.map((edge) => (edge === there ? { ...edge, ...ends, ...says } : edge)) };
      if (edges.length >= MAX_ARROWS || (between.length > 0 && !sourceColumn)) return null;
      return { nodes, edges: [...edges, { id: freshId(`${from.id} to ${target.id}`, edges), source: from.id, target: target.id, ...ends, ...says }] };
    }
    case "remove_arrow": {
      const target = findTable(diagram, to);
      const left = edges.filter((edge) => edge.source !== from.id || edge.target !== target?.id || (from_column !== "" && !same(edge.sourceColumn ?? "", from_column)));
      return left.length < edges.length ? { nodes, edges: left } : null;
    }
    default:
      return null;
  }
}

/** Skips what can't be made anymore, for when they changed the drawing by hand meanwhile. */
export const applyChanges = (diagram: Diagram, changes: readonly TableChange[]): Diagram => changes.reduce((now, change) => applyChange(now, change) ?? now, diagram);

/** One change, as a line to read before it goes in. */
export function changeToText({ do: kind, table, columns, to, label, from_column, to_column, piece, both_ways, number, new_number, reply }: TableChange): string {
  const list = columns.join(", ");
  const [start, end] = [from_column ? `${table}.${from_column}` : table, to_column ? `${to}.${to_column}` : to];
  const isA = piece?.replaceAll("-", " ") ?? "";
  /** In a sequence, where an arrow can go back to where it starts. */
  const which = `arrow${number === undefined ? "" : ` ${number}`}, from ${table} to ${same(table, to) ? "itself" : to}`;
  switch (kind) {
    case "change_arrow":
      return `Change ${which}: ${[...(label ? [`it says “${label}”`] : []), ...(reply ? ["it's a reply"] : [])].join(", and ")}`;
    case "move_arrow":
      return `Move ${which}. It's number ${new_number} then`;
    case "add_piece":
      return `Add ${table}${isA === "box" || same(isA, table) ? "" : ` (${isA})`}`;
    case "change_kind":
      return `Make ${table} a different kind of piece: ${isA}`;
    case "rename_piece":
      return `Rename ${table} to ${to}`;
    case "remove_piece":
      return `Remove ${table}, and its arrows`;
    case "add_table":
      return `Add the table ${table}${list ? `: ${list}` : ", with no columns yet"}`;
    case "add_columns":
      return `Add to ${table}: ${list}`;
    case "rename_table":
      return `Rename the table ${table} to ${to}`;
    case "rename_column":
      return `In ${table}, rename ${list} to ${to}`;
    case "set_primary_key":
      return `Make ${columns.join(" and ")} the primary key of ${table}`;
    case "remove_primary_key":
      return `Take the primary key off ${table}`;
    case "remove_table":
      return `Remove the table ${table}, and its arrows`;
    case "remove_columns":
      return `Remove from ${table}: ${list}`;
    case "add_arrow":
      if (number !== undefined || reply || same(table, to)) return `Add ${reply ? "a reply" : "an arrow"} from ${table} to ${same(table, to) ? "itself" : to}${number === undefined ? "" : `, as number ${number}`}${label ? `: “${label}”` : ""}`;
      return `Add an arrow ${both_ways ? `both ways between ${start} and ${end}` : `from ${start} to ${end}`}${label ? `: “${label}”` : ""}`;
    case "remove_arrow":
      if (number !== undefined) return `Remove ${which}`;
      return `Remove the arrow from ${start} to ${end}`;
  }
}
