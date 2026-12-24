// Turns JavaScript values into text, for console.log and for "got" and
// "expected" in test results. Browsers have no util.inspect, so this is a small
// one: enough for the values interview problems use.

import { MAX_VALUE_CHARS, type JsonValue, type RunnerLanguage } from "./protocol";

const MAX_DEPTH = 6;
const MAX_ITEMS = 100;

export function clip(text: string, max = MAX_VALUE_CHARS): string {
  return text.length <= max ? text : `${text.slice(0, max)}… (${text.length - max} more characters)`;
}

function formatKey(key: PropertyKey): string {
  if (typeof key === "symbol") return `[${String(key)}]`;
  return /^[A-Za-z_$][\w$]*$/.test(String(key)) ? String(key) : JSON.stringify(key);
}

function formatObject(value: object, seen: object[], budget: { left: number }): string {
  if (seen.includes(value)) return "[Circular]";
  if (seen.length >= MAX_DEPTH) return Array.isArray(value) ? "[…]" : "{…}";
  const inside = [...seen, value];
  const one = (item: unknown) => formatNested(item, inside, budget);
  const list = (items: string[], total: number) => (total > items.length ? [...items, `… ${total - items.length} more`] : items).join(", ");

  if (Array.isArray(value)) {
    const items: string[] = [];
    for (let i = 0; i < Math.min(value.length, MAX_ITEMS); i += 1) items.push(i in value ? one(value[i]) : "empty");
    return `[${list(items, value.length)}]`;
  }
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "Invalid Date" : value.toISOString();
  if (value instanceof RegExp) return String(value);
  if (value instanceof Promise) return "Promise {…}";
  if (value instanceof Map) {
    const items = [...value].slice(0, MAX_ITEMS).map(([k, v]) => `${one(k)} => ${one(v)}`);
    return value.size === 0 ? "Map(0) {}" : `Map(${value.size}) {${list(items, value.size)}}`;
  }
  if (value instanceof Set) {
    const items = [...value].slice(0, MAX_ITEMS).map(one);
    return value.size === 0 ? "Set(0) {}" : `Set(${value.size}) {${list(items, value.size)}}`;
  }
  const keys = Object.keys(value);
  const items = keys.slice(0, MAX_ITEMS).map((key) => `${formatKey(key)}: ${one((value as Record<string, unknown>)[key])}`);
  const proto = Object.getPrototypeOf(value) as { constructor?: { name?: string } } | null;
  const name = proto && proto !== Object.prototype ? proto.constructor?.name : "";
  const body = items.length === 0 ? "{}" : `{ ${list(items, keys.length)} }`;
  return name && name !== "Object" ? `${name} ${body}` : body;
}

function formatNested(value: unknown, seen: object[], budget: { left: number }): string {
  if (budget.left <= 0) return "…";
  // Lists inside lists cost something too, or a small value that repeats itself could take forever.
  if (typeof value === "object" && value !== null) budget.left -= 2;
  let text: string;
  if (typeof value === "string") text = JSON.stringify(clip(value));
  else if (typeof value === "bigint") text = `${value}n`;
  else if (typeof value === "function") text = `[Function${value.name ? `: ${value.name}` : ""}]`;
  else if (Object.is(value, -0)) text = "-0";
  else if (typeof value === "object" && value !== null) text = formatObject(value, seen, budget);
  else text = String(value);
  if (typeof value !== "object" || value === null) budget.left -= text.length;
  return text;
}

/** A value the way it would be written in code: strings are quoted. */
export function formatValue(value: unknown): string {
  try {
    return clip(formatNested(value, [], { left: MAX_VALUE_CHARS * 2 }));
  } catch {
    // A getter or a proxy of the person's own threw.
    return "[value could not be shown]";
  }
}

/** One console.log call as text: strings as they are, everything else as code. */
export function formatLogArguments(args: readonly unknown[]): string {
  return args.map((arg) => (typeof arg === "string" ? arg : formatValue(arg))).join(" ");
}

/** A JSON value written the way the language writes it, for showing a test's inputs. */
export function formatLiteral(value: JsonValue, language: RunnerLanguage): string {
  if (language === "typescript") return formatValue(value);
  if (value === null) return "None";
  if (value === true) return "True";
  if (value === false) return "False";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return clip(`[${value.map((item) => formatLiteral(item, language)).join(", ")}]`);
  return clip(`{${Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}: ${formatLiteral(item, language)}`).join(", ")}}`);
}
