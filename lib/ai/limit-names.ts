// The limits that staff can set, by their name in the router. No server
// code, so the form and its stories can use it.

export const LIMIT_NAMES = {
  code: "Claude Code",
  claude: "Claude models, all together",
  claude_month: "Claude models, for the whole month",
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
export type KeyPart = { name: LimitName; used: number; limit: number | null; unit: RouterLimit["unit"]; period: RouterLimit["period"]; /** Only there when this key has a limit of its own. */ own?: true };
export const shareOf = ({ used, limit }: KeyPart) => (limit ? Math.min(used / limit, 1) : 0);
export const warningOf = (part: KeyPart) => (shareOf(part) >= 1 ? "Used up" : shareOf(part) >= 0.8 ? "Close to the limit" : null);
/** The tokens of one request. A longer prompt is refused, and a longer reply stops there. */
export const TOKEN_NAMES = {
  prompt: "One prompt",
  reply_code: "A reply in Claude Code",
  reply_generate: "A reply in text",
  reply_vision: "A reply about an image",
  reply_summarize: "A summary",
} as const;
export type TokenName = keyof typeof TOKEN_NAMES;
export const TOKEN_ORDER = Object.keys(TOKEN_NAMES) as TokenName[];
export type TokenLimit = { name: TokenName; value: number; standard: number; set: boolean; min: number; max: number };
/** The longest prompt one key can send. `own` is what staff set for this key alone. */
export type PromptLimit = { limit: number; own: number | null };
export const tokenAmount = (value: number) => `${value.toLocaleString("en-US")} tokens`;
/** The parts that read a prompt. A key for images or speech alone has no use for a limit on it. */
const WITH_PROMPTS: readonly string[] = ["code", "generate", "vision", "summarize"];
export const readsPrompts = (scopes: readonly string[]) => scopes.some((scope) => WITH_PROMPTS.includes(scope));

export type RouterLimits = { state: "off" } | { state: "unavailable" } | { state: "ok"; limits: RouterLimit[]; /** Missing when the router doesn't have them. */ tokens?: TokenLimit[] };

const CENTS = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** "$2.50" or "800 credits". A bit of a cent isn't nothing. */
export const limitAmount = (value: number, unit: RouterLimit["unit"]) => (unit === "credits" ? `${value.toLocaleString("en-US")} credits` : value > 0 && value < 0.01 ? "less than $0.01" : CENTS.format(value));
export const PERIODS = { month: "a month", hour: "an hour" } as const;

/** Text and images can run on Claude, and then they count for the hourly limit of the Claude models too. */
const ON_CLAUDE: readonly string[] = ["generate", "vision"];
export const partsOf = (scopes: readonly string[]) => LIMIT_ORDER.filter((name) => scopes.includes(name) || ((name === "claude" || name === "claude_month") && scopes.some((scope) => ON_CLAUDE.includes(scope))));

/** The limits that a key of this kind has. */
export const limitsFit = (kind: "CODE" | "MODELS", name: LimitName) => (name === "code") === (kind === "CODE");

/** A router that has the monthly limit for Claude can also give one key its own limits, and say what a change would do before it's saved. */
export const canCheck = (use: RouterLimits) => use.state === "ok" && use.limits.some(({ name }) => name === "claude_month");

/** What one key's limits are where they aren't the ones for every key, in words. A limit of its own with the same amount doesn't count. */
export function ownLimits({ parts = [], prompt }: { parts?: readonly KeyPart[]; prompt?: PromptLimit }, general: readonly RouterLimit[] | null): string[] {
  const own = parts.filter(({ name, limit, own }) => own && !general?.some((all) => all.name === name && all.value === limit));
  return [
    ...own.map(({ name, limit, unit, period }) => `${LIMIT_NAMES[name]} ${limit === null ? "without a limit" : limit === 0 ? "turned off" : `${limitAmount(limit, unit)} ${PERIODS[period]}`}`),
    ...(prompt && prompt.own !== null ? [`${own.length > 0 ? "prompts" : "Prompts"} up to ${tokenAmount(prompt.limit)}`] : []),
  ];
}
