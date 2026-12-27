// The router's keys as staff pick from them: the id and name it has there, never the key, and whose it is.

import type { CodeUse } from "./code-use";
import { works } from "./key-dates";
import { keyOwnerName, type KeyHolder } from "./key-owner";

export type KeyRow = { id: string; name: string; who: string | null; /** False once it's off, paused or past its last day. */ works: boolean; /** Only for Claude Code. */ code: boolean };

export function toKeyRows(use: CodeUse, people: KeyHolder[], now: Date): KeyRow[] {
  if (use.state !== "ok") return [];
  const who = (id: string) => {
    const holder = people.find(({ keys }) => keys.includes(id));
    return holder ? keyOwnerName(holder, id) : null;
  };
  const row = (code: boolean) => (key: { id: string; name: string; expires?: string; state?: "paused" | "off" }): KeyRow => ({ id: key.id, name: key.name, who: who(key.id), works: works(key, now), code });
  return [...use.keys.map(row(true)), ...use.models.map(row(false))].sort((a, b) => (a.who ?? "~").localeCompare(b.who ?? "~") || a.name.localeCompare(b.name));
}
/** Unique, and both parts can be typed to find it. */
export const keyText = ({ name, who }: Pick<KeyRow, "name" | "who">) => (who ? `${who}, ${name}` : name);
