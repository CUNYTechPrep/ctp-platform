// What Claude Code keys spent this month. Only names and sums, so the pages'
// parts and their stories can use it.

import { quotaOf, type Quota } from "../homework/quota";
import type { KeyPart, PromptLimit } from "./limit-names";

/** One of the router's keys: its id and name there, never the key. In dollars. */
export type CodeSpend = { id: string; name: string; used: number; limit: number; /** The moment it stops, when it has an end. */ expires?: string; /** Missing for a key that staff didn't stop. */ state?: "paused" | "off"; /** Every part the key works for. Missing when the router didn't say. */ parts?: KeyPart[]; /** Missing when it reads no prompts, or the router didn't say. */ prompt?: PromptLimit };
export type ModelKey = Omit<CodeSpend, "used" | "limit">;
export type CodeUse = { state: "off" } | { state: "unavailable" } | { state: "ok"; keys: CodeSpend[]; /** The keys for the other models. They have limits for each part, and no total. */ models: ModelKey[] };

/** The router counts calendar months in UTC. */
export function monthQuota({ used, limit }: { used: number; limit: number }, now: Date): Quota {
  const month = (offset: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  return quotaOf({ used, limit, now, start: month(0), end: month(1) });
}

export const dollars = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD" });
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
export const dayInUtc = (date: Date) => DAY.format(date);
