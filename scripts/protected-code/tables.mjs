// The tables in prisma/schema.prisma, and types for them. The PR's generated client isn't
// there, because nothing of a PR is ever built here, so TypeScript gets these in its place.

export const WRITES = new Set(["create", "createMany", "createManyAndReturn", "update", "updateMany", "updateManyAndReturn", "upsert", "delete", "deleteMany"]);
export const READS = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy"]);
/** The queries that are about one row. What they give back has a method for each table it leads to, like `.findUnique({ where }).teams()`. */
export const ONE_ROW = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "create", "update", "upsert", "delete"]);
export const RAW = new Set(["$queryRaw", "$queryRawUnsafe", "$queryRawTyped", "$executeRaw", "$executeRawUnsafe"]);

export const SCHEMA = "prisma/schema.prisma";

/**
 * A mark in the schema, on a line of its own above a table or field:
 *
 *   /// @protected                 to read, change or filter by it needs Ryan
 *   /// @protected write           anyone may read it, and to change it needs Ryan
 *   /// @protected write spreads   and so does every function that changes it, for whoever calls that
 *   /// @open: why                 anyone may use it
 */
const MARK = /^@(protected|open)( write)?( spreads)?(?:: (\S.*))?$/;
const CLOSED = { access: "private", spreads: false };
const RANK = { open: 0, "read-only": 1, private: 2 };
function markOf(notes, line) {
  const said = notes.filter((note) => note.startsWith("@"));
  if (said.length === 0) return null;
  const [, kind, write, spreads, why = ""] = (said.length === 1 && MARK.exec(said[0])) || [];
  // One that can't be read protects as much as it can.
  if (!kind || (kind === "open" && (write || spreads))) return { ...CLOSED, line, text: said.join(" "), isWrong: true };
  return { access: kind === "open" ? "open" : write ? "read-only" : "private", spreads: Boolean(spreads), line, text: said[0], why };
}

/** Map from a table to its mark and its fields. A field that leads to another table has that table as `to`, and `many` when it leads to a list. */
export function readTables(schema) {
  const names = new Set([...schema.matchAll(/^\s*model\s+(\w+)\s*\{/gm)].map(([, name]) => name));
  const tables = new Map();
  let notes = [];
  let table = null;
  schema.split("\n").forEach((text, index) => {
    const [code, note] = text.split(/\/\/\/(.*)/);
    if (note !== undefined) notes.push(note.trim());
    const line = code.replace(/\/\/.*$/, "").trim();
    if (line === "") return;
    const [, name] = /^model\s+(\w+)\s*\{/.exec(line) ?? [];
    if (name) {
      table = { mark: markOf(notes, index + 1), line: index + 1, fields: new Map() };
      tables.set(name, table);
    } else if (line.startsWith("}")) table = null;
    else if (table) {
      const [, field, type, list] = /^(\w+)\s+(\w+)(\[\])?/.exec(line) ?? [];
      if (field) table.fields.set(field, { to: names.has(type) ? type : null, type, ...(names.has(type) && list ? { many: true } : {}), mark: markOf(notes, index + 1), line: index + 1 });
    }
    notes = [];
  });
  return tables;
}

const strictest = (...marks) => {
  const given = marks.filter(Boolean);
  if (given.length === 0) return null;
  return { access: given.reduce((most, { access }) => (RANK[access] > RANK[most] ? access : most), "open"), spreads: given.some(({ spreads }) => spreads) };
};

/** What counts for a PR: the stricter of what main and the PR say. A table that neither marks is closed. */
export function marksOf(main, head) {
  const marks = new Map();
  for (const name of new Set([...main.keys(), ...head.keys()])) {
    const both = [main.get(name), head.get(name)];
    const fields = new Map();
    for (const field of new Set(both.flatMap((table) => [...(table?.fields.keys() ?? [])]))) {
      const mark = strictest(...both.map((table) => table?.fields.get(field)?.mark));
      if (mark) fields.set(field, mark);
    }
    marks.set(name, { ...(strictest(...both.map((table) => table?.mark)) ?? CLOSED), fields });
  }
  return marks;
}

/** The marks that a PR takes off, or makes weaker. */
export function marksTakenOff(base, head) {
  const found = [];
  const look = (what, was, now, line) => {
    if (!was || was.access === "open") return;
    if (now && RANK[now.access] >= RANK[was.access] && (now.spreads || !was.spreads)) return;
    found.push({ what, was: was.text, now: now?.text ?? null, line });
  };
  for (const [name, table] of base) {
    const next = head.get(name);
    if (!next) continue;
    look(name, table.mark, next.mark, next.line);
    for (const [field, { mark }] of table.fields) if (next.fields.has(field)) look(`${name}.${field}`, mark, next.fields.get(field).mark, next.fields.get(field).line);
  }
  return found;
}

/** The fields with `@protected` of their own. A query doesn't give them back unless it names them (scripts/protected-fields.mjs). */
export const leftOutOf = (table) => new Set([...(table?.fields ?? [])].filter(([, { to, mark }]) => !to && mark?.access === "private").map(([name]) => name));

export const propertyOf = (table) => table[0].toLowerCase() + table.slice(1);

export function clientTypes(tables) {
  const calls = (table) => [...READS, ...WRITES].map((name) => `  ${name}(...input: any[]): ${ONE_ROW.has(name) ? `One_${table}` : "Promise<any>"};`).join("\n");
  const next = ({ fields }) => [...fields].flatMap(([name, { to, many }]) => (to ? [`  ${name}(...input: any[]): ${many ? "Promise<any>" : `One_${to}`};`] : [])).join("\n");
  const raw = [...RAW].map((name) => `  ${name}<T = any>(...input: any[]): Promise<T>;`).join("\n");
  return [
    ...[...tables].flatMap(([name, table]) => [`export interface Table_${name} {\n${calls(name)}\n}`, `export interface One_${name} extends Promise<any> {\n${next(table)}\n}`]),
    `export declare class PrismaClient {\n  constructor(...input: any[]);\n${[...tables.keys()].map((name) => `  ${propertyOf(name)}: Table_${name};`).join("\n")}`,
    raw,
    "  $transaction<T>(work: (tx: PrismaClient) => Promise<T>, ...rest: any[]): Promise<T>;",
    "  $transaction(work: any[], ...rest: any[]): Promise<any>;",
    "  $extends(...input: any[]): PrismaClient;\n  $connect(): Promise<void>;\n  $disconnect(): Promise<void>;\n}",
    "export declare namespace Prisma { type TransactionClient = PrismaClient; const sql: any; const raw: any; const join: any; const empty: any; }",
  ].join("\n");
}
