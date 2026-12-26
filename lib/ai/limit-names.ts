// The spending limits that staff can set, by their name in the router. No server
// code, so the form and its stories can use it.

export const LIMIT_NAMES = {
  code: "Claude Code",
  claude: "Claude models, all together",
  generate: "Text",
  vision: "Looking at images",
  summarize: "Summaries",
  image: "Making images",
  speak: "Speech",
  transcribe: "Turning speech into text",
  embed: "Embeddings",
  decide: "Decisions",
  safety: "Safety checks",
} as const;
export type LimitName = keyof typeof LIMIT_NAMES;
export const LIMIT_ORDER = Object.keys(LIMIT_NAMES) as LimitName[];

/** For each key. A `value` or `standard` of null is no limit of its own. `set` is whether staff changed it. */
export type RouterLimit = { name: LimitName; value: number | null; standard: number | null; set: boolean; max: number; unit: "usd" | "credits"; period: "month" | "hour" };
export type RouterLimits = { state: "off" } | { state: "unavailable" } | { state: "ok"; limits: RouterLimit[] };
