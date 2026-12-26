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
/** What one key used of one part, and its limit now. A `limit` of null is no limit of its own. */
export type KeyPart = { name: LimitName; used: number; limit: number | null; unit: RouterLimit["unit"]; period: RouterLimit["period"] };
export type RouterLimits = { state: "off" } | { state: "unavailable" } | { state: "ok"; limits: RouterLimit[] };

const CENTS = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** "$2.50" or "800 credits". A bit of a cent isn't nothing. */
export const limitAmount = (value: number, unit: RouterLimit["unit"]) => (unit === "credits" ? `${value.toLocaleString("en-US")} credits` : value > 0 && value < 0.01 ? "less than $0.01" : CENTS.format(value));
export const PERIODS = { month: "a month", hour: "an hour" } as const;

/** Text and images can run on Claude, and then they count for the hourly limit of the Claude models too. */
const ON_CLAUDE: readonly string[] = ["generate", "vision"];
export const partsOf = (scopes: readonly string[]) => LIMIT_ORDER.filter((name) => scopes.includes(name) || (name === "claude" && scopes.some((scope) => ON_CLAUDE.includes(scope))));
