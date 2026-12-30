// What Claude Code keys spent this month. Only names and sums, so the pages'
// parts and their stories can use it.

import { quotaOf, type Quota } from "../homework/quota";
import { works } from "./key-dates";
import type { KeyPart, PromptLimit } from "./limit-names";

/** One of the router's keys: its id and name there, never the key. In dollars. */
export type CodeSpend = { id: string; name: string; used: number; limit: number; /** The moment it stops, when it has an end. */ expires?: string; /** The router's names of what it works for. Missing when the router didn't say. */ can?: readonly string[]; /** Missing for a key that staff didn't stop. */ state?: "paused" | "off"; /** Every part the key works for. Missing when the router didn't say. */ parts?: KeyPart[]; /** Missing when it reads no prompts, or the router didn't say. */ prompt?: PromptLimit; /** The id of the key whose limits this one shares. What it used is then what they all used. */ shares?: string };
export type ModelKey = Omit<CodeSpend, "used" | "limit">;
export type CodeUse = { state: "off" } | { state: "unavailable" } | { state: "ok"; keys: CodeSpend[]; /** The keys for the other models. They have limits for each part, and no total. */ models: ModelKey[]; /** The router can let a person's keys share one set of limits. An older one can't. */ sharing?: true; /** The id of every key in the router's list, also one that's in neither of the two because the router left something out. Only from readCodeUse(), never for a page. */ listed?: readonly string[] };

/** The key that has the limits this one spends. */
export const limitsOf = ({ id, shares }: Pick<ModelKey, "id" | "shares">) => shares ?? id;
/** One key for each set of limits, so nothing is counted twice. One that works comes first. */
export function perLimits<Key extends ModelKey>(keys: readonly Key[], now: Date): Key[] {
  const groups = new Map<string, Key>();
  for (const key of keys) {
    const one = groups.get(limitsOf(key));
    if (!one || (!works(one, now) && works(key, now))) groups.set(limitsOf(key), key);
  }
  return [...groups.values()];
}
/** Whether other keys spend the same limits. */
export const isShared = (key: Pick<ModelKey, "id" | "shares">, all: readonly ModelKey[]) => all.some((other) => other.id !== key.id && limitsOf(other) === limitsOf(key));

/** Every part that any of these keys works for, once. For keys that spend the same limits. */
export const everyPart = (keys: readonly Pick<ModelKey, "parts">[]): KeyPart[] => [...new Map(keys.flatMap(({ parts }) => parts ?? []).map((part) => [part.name, part])).values()];

/** The router counts calendar months in UTC. */
export function monthQuota({ used, limit }: { used: number; limit: number }, now: Date): Quota {
  const month = (offset: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  return quotaOf({ used, limit, now, start: month(0), end: month(1) });
}

export const dollars = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD" });
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
export const dayInUtc = (date: Date) => DAY.format(date);
