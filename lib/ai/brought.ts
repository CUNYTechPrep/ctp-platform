// The model backends that EPL partners bring themselves: their own endpoint, with their own key (docs/ai.md). The key goes from
// their browser to CTP's classroom router, and the platform never has it. Pure, so the forms can use it too.

import { z } from "zod";

/** What the router's ids for these start with, like brought:acme. */
export const BROUGHT = "brought:";
/** The router's name for one of their models, like acme/haiku. Ours have no slash. */
export const isBroughtModel = (name: string) => /^[a-z][a-z0-9-]{1,19}\/(?!sk-)[A-Za-z0-9][A-Za-z0-9._:-]{0,39}$/.test(name);
/** "haiku" of acme/haiku. */
export const shortModel = (scope: string) => scope.slice(scope.indexOf("/") + 1);

export const FORMATS = { anthropic: "Anthropic", openai: "OpenAI" } as const;
export type Format = keyof typeof FORMATS;
/** The endpoints that work right away. Prompts go to the address, so staff approve any other one first. */
export const PROVIDERS = [
  { id: "anthropic", name: "Anthropic", format: "anthropic", address: "https://api.anthropic.com" },
  { id: "openai", name: "OpenAI", format: "openai", address: "https://api.openai.com/v1" },
  { id: "openrouter", name: "OpenRouter", format: "openai", address: "https://openrouter.ai/api/v1" },
] as const satisfies readonly { id: string; name: string; format: Format; address: string }[];
export const KEY_HEADERS = ["authorization", "x-api-key", "api-key"] as const;

/** What the router takes. Shorter ones could be found inside an ordinary word. */
export const KEY_MIN = 16;

/** The names of what goes along with each request, so of extra headers and of values in the address. Their values never leave the router. */
export type Extras = { headers: string[]; query: string[] };
const listed = (names: readonly string[]) => [...names].sort().join();
const urlOf = (address: string) => (URL.canParse(address.trim()) ? new URL(address.trim()) : null);
/** What's wrong with an address, before it's sent. The router looks at more than this. */
export function addressProblem(address: string): string | null {
  const url = urlOf(address);
  if (!url || url.protocol !== "https:" || /\s/.test(address.trim())) return "The address has to start with https://.";
  if (url.username || url.password) return "Leave a user name or a password out of the address.";
  return url.search || url.hash ? "Leave out what comes after a ? or a #. Extra values have their own boxes." : null;
}
/** The way the router keeps it: without / at the end, and in Anthropic's format without /v1, which it adds itself. So two with the same one are the same address. */
export function plainAddress(address: string, format: Format): string {
  const url = urlOf(address);
  if (!url) return address.trim();
  const path = url.pathname.replace(/\/+$/, "");
  return url.origin + (format === "anthropic" ? path.replace(/\/v1$/, "") : path);
}
/**
 * What another key means for the approval. The router asks CTP again when the address changes, or anything that goes along with it, and until
 * then fellows can't use it. "values" when only the router can tell, because nothing but the values could be different. Null when it stays as it is.
 */
export function asksAgain(before: { format: Format; address: string; extras: Extras; waits: boolean }, next: { known: boolean; address: string; extras: Extras }): "yes" | "values" | null {
  // It waits already, or it's a provider that needs no approval.
  if (before.waits || next.known) return null;
  const headers = next.extras.headers.map((name) => name.trim().toLowerCase());
  const query = next.extras.query.map((name) => name.trim());
  if (plainAddress(before.address, before.format) !== plainAddress(next.address, before.format) || listed(headers) !== listed(before.extras.headers) || listed(query) !== listed(before.extras.query)) return "yes";
  return headers.length + query.length > 0 ? "values" : null;
}

export const STATUSES = ["ready", "no_models", "needs_approval", "off", "deleting", "deleted"] as const;
export type BroughtStatus = (typeof STATUSES)[number];
export const STATUS_WORDS: Record<BroughtStatus, { name: string; about: string }> = {
  ready: { name: "On", about: "Fellows on your teams can make a key for it." },
  no_models: { name: "No models yet", about: "Pick the models that fellows can use. Until then nobody can use it." },
  needs_approval: { name: "Waiting for CTP", about: "CTP looks at the address first, because the fellows' prompts go there. Nobody can use it until then." },
  off: { name: "Turned off", about: "CTP turned it off, so nobody can use it. Ask CTP about it. Until it's on again, you can't delete it or put in another key." },
  deleting: { name: "Being deleted", about: "Nobody can use it anymore. Its key isn't deleted from the router yet. Press Delete again." },
  deleted: { name: "Deleted", about: "Its key is deleted." },
};

export const MOST_MODELS = 50;
export const MODEL_NAME_MAX = 40;
const MOST_TOKENS = 100_000_000_000;
const noKey = (text: string) => !text.startsWith("sk-");
const LOOKS_LIKE_KEY = "That looks like a key. Leave it out of here.";

export const shortSchema = z.string().regex(/^[a-z][a-z0-9-]{1,19}$/, "Use 2 to 20 small letters, digits and -, starting with a letter.").refine(noKey, LOOKS_LIKE_KEY);
/** For one that isn't there yet. /partner/models/new is the page to connect one. */
export const newShortSchema = shortSchema.refine((short) => short !== "new", "Pick another short name. This one is taken.");
export const backendNameSchema = z.string().trim().min(1, "Give it a name.").max(40, "A name has at most 40 characters.").regex(/^[^\p{Cc}]*$/u, "Leave out line breaks.").refine(noKey, LOOKS_LIKE_KEY);
/** The provider's own name for a model. */
export const providerModelSchema = z.string().regex(/^[A-Za-z0-9@][A-Za-z0-9._:/@+-]{0,149}$/, "Type the provider's name for the model, without spaces.").refine(noKey, LOOKS_LIKE_KEY);
const modelNameSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,39}$/).refine(noKey, LOOKS_LIKE_KEY);
/** Whole tokens a month. Null for no limit. */
export const tokensSchema = z.number().int().nonnegative().max(MOST_TOKENS).nullable();

export const offerSchema = z.strictObject({ name: modelNameSchema, model: providerModelSchema, limit: tokensSchema });
export type Offer = z.infer<typeof offerSchema>;
export const offersSchema = z.array(offerSchema).max(MOST_MODELS, `Pick at most ${MOST_MODELS} models.`).refine((offers) => new Set(offers.map(({ name }) => name)).size === offers.length && new Set(offers.map(({ model }) => model)).size === offers.length, "Each model can be there once.");

/** What a fellow types for a model: the provider's name without what's before the last slash. Never one that's taken. */
export function nameForModel(model: string, taken: readonly string[]): string {
  const clean = (model.split("/").at(-1) ?? "").replace(/[^A-Za-z0-9._:-]/g, "-").replace(/^(?:sk-|[^A-Za-z0-9])+/, "").slice(0, MODEL_NAME_MAX) || "model";
  for (let next = clean, at = 2; ; at++) {
    if (!taken.includes(next)) return next;
    next = `${clean.slice(0, MODEL_NAME_MAX - 4)}-${at}`;
  }
}

/** "12,000,000", from what someone typed with or without commas. Undefined when it isn't a whole number that fits, and null for nothing. */
export function readTokens(typed: string): number | null | undefined {
  const text = typed.replace(/[\s,]/g, "");
  if (text === "") return null;
  return /^\d{1,12}$/.test(text) && Number(text) <= MOST_TOKENS ? Number(text) : undefined;
}
export const inTokens = (value: number) => `${value.toLocaleString("en-US")} ${value === 1 ? "token" : "tokens"}`;

/** The same ones, from another place each time. When there's no time for all of them, one that keeps failing doesn't hold up the ones after it. */
export const fromSomewhere = <T>(all: readonly T[], start = Math.floor(Math.random() * all.length)): T[] => [...all.slice(start), ...all.slice(0, start)];

/** With fewer fellows who used it, a number would say what one of them does. */
export const ENOUGH_FELLOWS = 5;
/** How much was used, for its owner: whole millions, and nothing while only a few fellows used it. */
export function usedInWords(used: number, fellows: number): string {
  if (fellows < ENOUGH_FELLOWS) return "Not enough use yet to show";
  return used < 1_000_000 ? "Under 1 million tokens" : `About ${Math.round(used / 1_000_000).toLocaleString("en-US")} million tokens`;
}
