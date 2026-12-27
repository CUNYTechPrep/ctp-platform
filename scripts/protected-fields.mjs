// Writes generated/protected-fields.ts: every field with `/// @protected` above it in prisma/schema.prisma. The database
// clients leave those out of what a query gives back, unless the query names them (docs/protected-code.md). It runs after
// `prisma generate`, so there's no list to keep by hand.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { leftOutOf, propertyOf, readTables, SCHEMA } from "./protected-code/tables.mjs";

/** For each table that has any: its name on the client, and the fields. */
export function protectedFields(schema) {
  const all = [...readTables(schema)].map(([name, table]) => [propertyOf(name), Object.fromEntries([...leftOutOf(table)].map((field) => [field, true]))]);
  return Object.fromEntries(all.filter(([, fields]) => Object.keys(fields).length > 0));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL("../", import.meta.url);
  const fields = protectedFields(readFileSync(new URL(SCHEMA, root), "utf8"));
  mkdirSync(new URL("generated/", root), { recursive: true });
  // Frozen, inside too, so nothing changes it while the app runs.
  const lines = Object.entries(fields).map(([table, each]) => `  ${table}: Object.freeze(${JSON.stringify(each)} as const),`);
  writeFileSync(new URL("generated/protected-fields.ts", root), `// Written by scripts/protected-fields.mjs from the marks in prisma/schema.prisma. Don't change it here.\nexport const PROTECTED_FIELDS = Object.freeze({\n${lines.join("\n")}\n});\n`);
}
