// The tables in prisma/schema.prisma, and types for them. The PR's generated client isn't
// there, because nothing of a PR is ever built here, so TypeScript gets these in its place.

export const WRITES = new Set(["create", "createMany", "createManyAndReturn", "update", "updateMany", "updateManyAndReturn", "upsert", "delete", "deleteMany"]);
export const READS = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy"]);
export const RAW = new Set(["$queryRaw", "$queryRawUnsafe", "$queryRawTyped", "$executeRaw", "$executeRawUnsafe"]);

/** Map from a table to its fields that lead to another table. */
export function readTables(schema) {
  const names = [...schema.matchAll(/^model\s+(\w+)\s*\{/gm)].map(([, name]) => name);
  const tables = new Map();
  for (const [, name, body] of schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
    const links = new Map();
    for (const [, field, type] of body.matchAll(/^\s+(\w+)\s+(\w+)(?:\[\]|\?)?(?=\s|$)/gm)) if (names.includes(type)) links.set(field, type);
    tables.set(name, links);
  }
  return tables;
}

export const propertyOf = (table) => table[0].toLowerCase() + table.slice(1);

export function clientTypes(tables) {
  const calls = [...READS, ...WRITES].map((name) => `  ${name}(...input: any[]): Promise<any>;`).join("\n");
  const raw = [...RAW].map((name) => `  ${name}<T = any>(...input: any[]): Promise<T>;`).join("\n");
  return [
    ...[...tables.keys()].map((name) => `export interface Table_${name} {\n${calls}\n}`),
    `export declare class PrismaClient {\n  constructor(...input: any[]);\n${[...tables.keys()].map((name) => `  ${propertyOf(name)}: Table_${name};`).join("\n")}`,
    raw,
    "  $transaction<T>(work: (tx: PrismaClient) => Promise<T>, ...rest: any[]): Promise<T>;",
    "  $transaction(work: any[], ...rest: any[]): Promise<any>;",
    "  $extends(...input: any[]): PrismaClient;\n  $connect(): Promise<void>;\n  $disconnect(): Promise<void>;\n}",
    "export declare namespace Prisma { type TransactionClient = PrismaClient; const sql: any; const raw: any; const join: any; const empty: any; }",
  ].join("\n");
}
