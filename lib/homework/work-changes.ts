// What changed in a fellow's work between two messages to the interviewer, in short lines for it to
// read. The page works it out, because the platform keeps no older work. No server code, so the page can use it.

import type { DesignAnswer } from "./design-answers";
import { DIAGRAM_KINDS, type Diagram, type DiagramKind } from "./diagram";
import { DIAGRAM_TYPES, type DiagramType } from "./diagram-types";
import type { Work } from "./work";

type Piece = { id: string; label: string; kind: DiagramKind; columns: string[]; keys: string[] };
type Arrow = Omit<Diagram["edges"][number], "id">;
/** A diagram the way it was, without where its pieces sit. */
type SeenDiagram = { /** Which one it is now, from 0. Null once they removed it. */ at: number | null; type?: DiagramType; title: string; /** A fingerprint of what they wrote about it. */ words: string; pieces: Piece[]; arrows: Arrow[] };
/** Their work as it was at one message. */
export type SeenWork = { /** A fingerprint of the code or the written answer. */ words: string; diagrams: SeenDiagram[] };

export type WorkOnPage = Pick<Work, "body" | "language" | "drafts" | "answers">;

/** Enough to say what's new, and little enough to send again with every later message. */
export const MAX_CHANGES = 8;
export const MAX_CHANGE_CHARS = 200;

/** Says if a text is another one. Spaces don't count in writing. In code they can, so there only the ones at the end of a line don't. */
function fingerprint(text: string, isCode = false): string {
  let hash = 5381;
  const squeezed = isCode ? text.replace(/[^\S\n]+$/gm, "").trimEnd() : text.replace(/\s+/g, "");
  for (let at = 0; at < squeezed.length; at += 1) hash = (Math.imul(hash, 33) ^ squeezed.charCodeAt(at)) >>> 0;
  return `${squeezed.length}-${hash.toString(36)}`;
}

const seenDiagram = ({ title, diagram, explanation }: DesignAnswer, at: number): SeenDiagram => ({
  at,
  ...(diagram.type ? { type: diagram.type } : {}),
  title: title.trim(),
  words: fingerprint(explanation),
  pieces: diagram.nodes.map(({ id, data: { label, kind, columns = [], keys = [] } }) => ({ id, label, kind, columns, keys })),
  arrows: diagram.edges.map(({ id: _id, ...arrow }) => arrow),
});

export const seeWork = ({ body, language, drafts, answers }: WorkOnPage): SeenWork => ({ words: language ? fingerprint(drafts[language] ?? "", true) : fingerprint(body), diagrams: answers.map(seenDiagram) });

/** The diagrams moved up because one was removed. `move` gives the new place of each, or null. */
export const moveSeen = ({ diagrams, ...seen }: SeenWork, move: (at: number) => number | null): SeenWork => ({ ...seen, diagrams: diagrams.map((one) => ({ ...one, at: one.at === null ? null : move(one.at) })) });

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isText = (value: unknown): value is string => typeof value === "string";
const isTexts = (value: unknown) => Array.isArray(value) && value.every(isText);
const isMaybe = (value: unknown, is: string) => value === undefined || typeof value === is;
const isPiece = (value: unknown) => isObject(value) && isText(value.id) && isText(value.label) && DIAGRAM_KINDS.some((kind) => kind === value.kind) && isTexts(value.columns) && isTexts(value.keys);
const isArrow = (value: unknown) => isObject(value) && isText(value.source) && isText(value.target) && isMaybe(value.sourceColumn, "string") && isMaybe(value.targetColumn, "string") && isMaybe(value.label, "string") && isMaybe(value.bothWays, "boolean") && isMaybe(value.reply, "boolean");
const isSeenDiagram = (value: unknown) => isObject(value) && (value.at === null || Number.isInteger(value.at)) && (value.type === undefined || DIAGRAM_TYPES.some((type) => type === value.type)) && isText(value.title) && isText(value.words) && Array.isArray(value.pieces) && value.pieces.every(isPiece) && Array.isArray(value.arrows) && value.arrows.every(isArrow);
/** Anything can be in a browser's storage. */
export const isSeenWork = (value: unknown): value is SeenWork => isObject(value) && isText(value.words) && Array.isArray(value.diagrams) && value.diagrams.every(isSeenDiagram);
export const isChanges = (value: unknown): value is string[] => isTexts(value) && (value as string[]).length <= MAX_CHANGES + 1 && (value as string[]).every((line) => line.length <= MAX_CHANGE_CHARS);

const nameOf = ({ kind, label }: Piece) => (kind === "table" ? `the table ${label}` : label);
const added = (piece: Piece) => `Added ${nameOf(piece)}${piece.kind === "table" ? (piece.columns.length > 0 ? `: ${piece.columns.join(", ")}` : ", with no columns yet") : piece.kind === "box" ? "" : ` (${piece.kind.replaceAll("-", " ")})`}`;

/** The new name of each column that has another one now, in the same place of the list. */
function renamedColumns(before: Piece, now: Piece): Map<string, string> {
  if (before.columns.length !== now.columns.length) return new Map();
  return new Map(before.columns.flatMap((column, at) => (!now.columns.includes(column) && !before.columns.includes(now.columns[at]!) ? [[column, now.columns[at]!] as const] : [])));
}

function pieceChanges(before: Piece, now: Piece): string[] {
  const renamed = renamedColumns(before, now);
  const fresh = now.columns.filter((column) => !before.columns.includes(column) && ![...renamed.values()].includes(column));
  const gone = before.columns.filter((column) => !now.columns.includes(column) && !renamed.has(column));
  const keys = before.keys.map((key) => renamed.get(key) ?? key);
  return [
    ...(before.label === now.label ? [] : [`Renamed ${nameOf(before)} to ${now.label}`]),
    ...(before.kind === now.kind ? [] : [`Made ${now.label} a different kind of piece: ${now.kind.replaceAll("-", " ")}`]),
    ...[...renamed].map(([from, to]) => `In ${now.label}, renamed ${from} to ${to}`),
    ...(fresh.length > 0 ? [`Added to ${now.label}: ${fresh.join(", ")}`] : []),
    ...(gone.length > 0 ? [`Removed from ${now.label}: ${gone.join(", ")}`] : []),
    ...([...keys].sort().join("\n") === [...now.keys].sort().join("\n") ? [] : [now.keys.length > 0 ? `The primary key of ${now.label} is ${now.keys.join(" and ")} now` : `Took the primary key off ${now.label}`]),
  ];
}

function arrowChanges(before: SeenDiagram, now: SeenDiagram): string[] {
  const [old, here] = [new Map(before.pieces.map((piece) => [piece.id, piece])), new Map(now.pieces.map((piece) => [piece.id, piece]))];
  const newName = (id: string, column?: string) => (column && old.has(id) && here.has(id) ? (renamedColumns(old.get(id)!, here.get(id)!).get(column) ?? column) : column);
  // With the names it would have now, so a column with another name isn't another arrow.
  const moved = before.arrows.map((arrow) => ({ ...arrow, sourceColumn: newName(arrow.source, arrow.sourceColumn), targetColumn: newName(arrow.target, arrow.targetColumn) }));
  const ends = ({ source, target, sourceColumn = "", targetColumn = "" }: Arrow) => JSON.stringify([source, target, sourceColumn, targetColumn]);
  const all = (arrow: Arrow) => `${ends(arrow)}${JSON.stringify([Boolean(arrow.bothWays), arrow.label ?? ""])}`;
  const inWords = ({ source, target, sourceColumn, targetColumn, bothWays, label }: Arrow) => {
    const end = (id: string, column?: string) => `${(here.get(id) ?? old.get(id))?.label ?? id}${column ? `.${column}` : ""}`;
    return `${bothWays ? "both ways between" : "from"} ${end(source, sourceColumn)} ${bothWays ? "and" : "to"} ${end(target, targetColumn)}${label ? `: ${label}` : ""}`;
  };
  const same = new Set(now.arrows.map(all));
  const was = new Set(moved.map(all));
  const fresh = now.arrows.filter((arrow) => !was.has(all(arrow)));
  // An arrow goes along with its piece, so that's not said twice.
  const gone = moved.filter((arrow) => !same.has(all(arrow)) && here.has(arrow.source) && here.has(arrow.target));
  const sameEnds = (one: Arrow) => (other: Arrow) => ends(one) === ends(other);
  return [
    ...fresh.map((arrow) => `${gone.some(sameEnds(arrow)) ? "Changed what an arrow says, and it's now" : "Added an arrow"} ${inWords(arrow)}`),
    ...gone.filter((arrow) => !fresh.some(sameEnds(arrow))).map((arrow) => `Removed the arrow ${inWords(arrow)}`),
  ];
}

const FOR: Record<DiagramType, string> = { tables: "tables", system: "a system", sequence: "a sequence" };

/** What happens in a sequence, where the order counts and the same arrow can be there twice. */
function sequenceChanges(before: SeenDiagram, now: SeenDiagram): string[] {
  const [old, here] = [new Map(before.pieces.map(({ id, label }) => [id, label])), new Map(now.pieces.map(({ id, label }) => [id, label]))];
  const inWords = ({ source, target, label, reply }: Arrow) => `${here.get(source) ?? old.get(source) ?? source} to ${source === target ? "itself" : (here.get(target) ?? old.get(target) ?? target)}${reply ? ", a reply" : ""}${label ? `: ${label}` : ""}`;
  /** What's in the first list and not in the second, counting how often. */
  const without = (list: string[], other: string[]) => {
    const left = [...other];
    return list.map((line) => {
      const at = left.indexOf(line);
      if (at === -1) return true;
      left.splice(at, 1);
      return false;
    });
  };
  const was = before.arrows.filter(({ source, target }) => here.has(source) && here.has(target)).map(inWords);
  const is = now.arrows.map(inWords);
  const [gone, fresh] = [without(was, is), without(is, was)];
  const across = (pieces: Piece[], other: Map<string, string>) => pieces.filter(({ id }) => other.has(id)).map(({ id }) => id).join("\n");
  const moved = was.filter((_, at) => !gone[at]).join("\n") !== is.filter((_, at) => !fresh[at]).join("\n");
  return [
    ...(across(before.pieces, here) === across(now.pieces, old) ? [] : [`From left to right it's ${now.pieces.map(({ label }) => label).join(", ")} now`]),
    ...is.flatMap((line, at) => (fresh[at] ? [`Added as number ${at + 1}: ${line}`] : [])),
    ...was.flatMap((line, at) => (gone[at] ? [`Removed the arrow ${line}`] : [])),
    ...(moved ? [`Put the arrows in another order: ${is.map((line, at) => `${at + 1}. ${line}`).join("; ")}`] : []),
  ];
}

function diagramChanges(before: SeenDiagram, now: SeenDiagram): string[] {
  const old = new Map(before.pieces.map((piece) => [piece.id, piece]));
  return [
    ...(before.type && now.type && before.type !== now.type ? [`It's for ${FOR[now.type]} now`] : []),
    ...(before.title === now.title ? [] : [now.title ? `It's called ${now.title} now` : `It isn't called ${before.title} anymore`]),
    ...before.pieces.filter(({ id }) => !now.pieces.some((piece) => piece.id === id)).map((piece) => `Removed ${nameOf(piece)}`),
    ...now.pieces.flatMap((piece) => (old.has(piece.id) ? pieceChanges(old.get(piece.id)!, piece) : [added(piece)])),
    ...(now.type === "sequence" ? sequenceChanges(before, now) : arrowChanges(before, now)),
    ...(before.words === now.words ? [] : ["Changed the explanation"]),
  ];
}

/** Every change, a line each. Moving a piece somewhere else isn't one. */
export function workChanges(before: SeenWork, now: SeenWork): string[] {
  const few = before.diagrams.length > 1 || now.diagrams.length > 1;
  const lines = [
    ...(before.words === now.words ? [] : ["Changed what they wrote"]),
    ...before.diagrams.flatMap(({ at, title, pieces }, index) => {
      const name = `Diagram ${index + 1}${title ? `, ${title}` : ""}`;
      if (at === null || !now.diagrams[at]) return [`Removed what was ${name}${pieces.length > 0 ? `, with ${pieces.map(({ label }) => label).join(", ")}` : ""}`];
      return at === index ? [] : [`What was ${name} is Diagram ${at + 1} now`];
    }),
    ...now.diagrams.flatMap((diagram, index) => {
      const old = before.diagrams.find(({ at }) => at === index);
      const start = few ? `Diagram ${index + 1}: ` : "";
      if (old) return diagramChanges(old, diagram).map((line) => `${start}${line}`);
      // The first one is there as soon as they draw in it, so only its pieces are new.
      const empty: SeenDiagram = { at: index, title: "", words: fingerprint(""), pieces: [], arrows: [] };
      return [...(index > 0 ? [`Added Diagram ${index + 1}${diagram.type ? `, for ${FOR[diagram.type]}` : ""}`] : []), ...diagramChanges(empty, diagram).map((line) => `${start}${line}`)];
    }),
  ];
  const short = lines.map((line) => (line.length > MAX_CHANGE_CHARS ? `${line.slice(0, MAX_CHANGE_CHARS - 1)}…` : line));
  const more = short.length - MAX_CHANGES;
  return more > 0 ? [...short.slice(0, MAX_CHANGES), `And ${more} more ${more === 1 ? "change" : "changes"}`] : short;
}
