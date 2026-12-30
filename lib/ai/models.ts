// The models that a router key can work for, and who may use which (docs/ai.md). Pure, so the forms can use it.

import { z } from "zod";

import { isBroughtModel } from "./brought";
import { LIMIT_NAMES, LIMIT_ORDER, type LimitName } from "./limit-names";

/** The router's names. The two for all Claude models together are limits, and not something a key can work for. */
export type ModelName = Exclude<LimitName, "claude" | "claude_month">;
export const MODELS = LIMIT_ORDER.filter((name): name is ModelName => name !== "claude" && name !== "claude_month");
export const isModel = (name: string): name is ModelName => (MODELS as string[]).includes(name);

export const MODEL_ABOUT: Record<ModelName, string> = {
  code: "For an agent that writes code on your own computer, like OpenCode. It doesn't work in Claude Code yet.",
  generate: "Writes answers, stories or data from a prompt.",
  vision: "Answers questions about a picture.",
  summarize: "Makes a long text short.",
  image: "Draws a picture from a prompt.",
  speak: "Reads a text out loud.",
  transcribe: "Writes down what someone says in a recording.",
  embed: "Turns text into numbers, to search by meaning.",
  decide: "Picks one of a few answers, fast.",
  safety: "Says if a text isn't safe to show.",
};

/** What everyone who can have a key may use until staff change it. The rest is given to whoever needs it. */
const STANDARD: readonly ModelName[] = ["code", "generate", "summarize"];
/** A team's key is for its project's site, and a coding key is for one person. */
export const TEAM_MODELS = MODELS.filter((name) => name !== "code");

type Holder = { /** What staff saved. Null when they never changed it. */ saved: readonly string[] | null; team: boolean; /** Staff hand these out, so they start with all of them. */ staff?: boolean };
export function mayUse({ saved, team, staff = false }: Holder): ModelName[] {
  const list: readonly string[] = saved ?? (staff ? MODELS : STANDARD);
  return (team ? TEAM_MODELS : MODELS).filter((name) => list.includes(name));
}

/** What a new key is for: at least one, and each of them once. */
export const keyModelsSchema = z.array(z.enum(MODELS as [ModelName, ...ModelName[]])).min(1).max(MODELS.length).transform((list) => MODELS.filter((name) => list.includes(name)));
/** Coding has a budget and a table of its own, so a key that works for it counts as one of those. */
export const kindOf = (models: readonly string[]) => (models.includes("code") ? "CODE" : "MODELS");
export const isMix = (models: readonly string[]) => models.includes("code") && models.length > 1;

const LIST = new Intl.ListFormat("en");
/** "Coding, Text, and Speech". One of a partner's backend has the name it has there, like acme/haiku. */
export const modelsInWords = (models: readonly string[]) => LIST.format([...MODELS.filter((name) => models.includes(name)).map((name) => LIMIT_NAMES[name]), ...models.filter(isBroughtModel)]);
/** What a key works for beyond what its owner may use. */
export const beyond = (can: readonly string[] | undefined, may: readonly string[]) => MODELS.filter((name) => can?.includes(name) && !may.includes(name));

/** A change for one or more people or teams. A model that isn't in it stays as it is for each of them. */
const some = z.array(z.enum(MODELS as [ModelName, ...ModelName[]])).max(MODELS.length);
export const grantFields = { give: some, take: some };
export const changesSomething = ({ give, take }: { give: readonly ModelName[]; take: readonly ModelName[] }) => give.length + take.length > 0 && !give.some((name) => take.includes(name));
export const PICK_MODELS = "Pick at least one model to give or take away.";
