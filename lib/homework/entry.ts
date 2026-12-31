// The weekly self-advocacy entry: one claim for each dimension, each with something
// that shows it (turns they picked from a chat, or a link), and who helped them that week. No server code, so the page can use it.

import { z } from "zod";

import { hideSecrets } from "./ai-log";

/** `example` is what could show it: pasted for Agents, and a link for the others. */
export const DIMENSIONS = [
  { id: "agents", name: "Agents", example: "Pick the part that shows it: what you asked, what the agent said, and what you did next." },
  { id: "execution", name: "Execution", example: "A pull request with the issue it closes, or a solved problem with its tests." },
  { id: "ownership", name: "Ownership", example: "Work you broke down, a deploy you shipped, or a slip you flagged early." },
  { id: "collaboration", name: "Collaboration", example: "A review that caught a bug, or a decision you wrote up." },
] as const;
export type Dimension = (typeof DIMENSIONS)[number]["id"];

export const MAX_CLAIM_CHARS = 1_000;
export const MAX_LINK_CHARS = 500;
export const MAX_TURNS_CHARS = 10_000;

/** The link is as they typed it, so it may not be an address. */
const claimSchema = z.object({ text: z.string().max(MAX_CLAIM_CHARS), link: z.string().max(MAX_LINK_CHARS) }).strict();
/** Which kind of chat turns come from. It says nothing about which chat, and there's no way back to it. */
export const PICKED_FROM = ["session", "interview", "drawing"] as const;
export type PickedFrom = (typeof PICKED_FROM)[number];
export const SPEAKERS = ["You", "Agent", "Interviewer", "Reply", "Session"] as const;
export const MAX_PICKS = 20;
export const MAX_PICKED = 60;
const pickedTurnSchema = z.object({ who: z.enum(SPEAKERS), text: z.string().min(1).max(MAX_TURNS_CHARS), /** Something between this one and the one before is left out. */ gap: z.literal(true).optional() }).strict();
const pickSchema = z.object({ from: z.enum(PICKED_FROM), turns: z.array(pickedTurnSchema).min(1).max(MAX_PICKED) }).strict();
export type PickedTurn = z.infer<typeof pickedTurnSchema>;
/** Turns a fellow picked from one chat. "You" is the fellow. */
export type PickedTurns = z.infer<typeof pickSchema>;
/** Agents has turns, not a link: `picked` ones, and in entries from before that, `turns` they pasted. Older ones can still have a link. */
const agentsSchema = claimSchema.extend({ turns: z.string().max(MAX_TURNS_CHARS).optional(), picked: z.array(pickSchema).max(MAX_PICKS).optional() }).strict();
/** All the turns of an entry together, pasted and picked. */
export const turnsLength = ({ turns = "", picked = [] }: { turns?: string; picked?: PickedTurns[] }) => turns.length + picked.reduce((sum, pick) => sum + pick.turns.reduce((all, { text }) => all + text.length, 0), 0);
/** Fellows can add as many as they want. This only keeps one save from getting huge. */
export const MAX_KUDOS = 100;
export const MAX_WHO_CHARS = 100;
export const MAX_KUDO_CHARS = 500;
/**
 * The blanks in “[who] helped me with [helpedWith], and now [now].” `to` is the profile of the fellow they picked from the
 * list, under the line that says that this fellow reads it. Without it, only whoever reads the entry does. A name alone is never enough,
 * because people can change theirs.
 */
const kudoSchema = z.object({ who: z.string().max(MAX_WHO_CHARS), helpedWith: z.string().max(MAX_KUDO_CHARS), now: z.string().max(MAX_KUDO_CHARS), to: z.guid().optional() }).strict();
/** `noOne` is an answer too, and then the list is empty. */
const kudosSchema = z
  .object({ noOne: z.boolean(), people: z.array(kudoSchema).max(MAX_KUDOS) })
  .strict()
  .refine(({ noOne, people }) => !noOne || people.length === 0);
export type Kudo = z.infer<typeof kudoSchema>;
export type Kudos = z.infer<typeof kudosSchema>;

/** The whole entry, because it saves while they type. */
export const claimsSchema = z.object({ agents: agentsSchema.refine((claim) => turnsLength(claim) <= MAX_TURNS_CHARS, "Those are more turns than fit. Take some out."), execution: claimSchema, ownership: claimSchema, collaboration: claimSchema, kudos: kudosSchema }).strict();
export type Claim = z.infer<typeof agentsSchema>;
export type Claims = z.infer<typeof claimsSchema>;

const EMPTY: Claim = { text: "", link: "" };
export const NO_CLAIMS: Claims = { agents: EMPTY, execution: EMPTY, ownership: EMPTY, collaboration: EMPTY, kudos: { noOne: false, people: [] } };

/** Turns that are fine to keep: without what looks like a key or a password, and no longer than what fits. Hiding can make a text longer. The database refuses a zero character, and half of an emoji where it was cut. */
export const safeTurns = (text: string) => hideSecrets(text.replaceAll("\0", "")).slice(0, MAX_TURNS_CHARS).replace(/\p{Surrogate}/gu, "…");

/** Picked turns the way they're saved and shown. One with nothing left in it goes. */
export function safePick({ from, turns }: PickedTurns): PickedTurns | null {
  const safe = turns.map(({ text, ...turn }) => ({ ...turn, text: safeTurns(text).trim() })).filter(({ text }) => text !== "");
  return safe.length > 0 ? { from, turns: safe } : null;
}

/** The entry as it's saved. The page hides secrets too, but a save can go out before it does. */
export const safeClaims = ({ agents: { turns, picked, ...agents }, ...claims }: Claims): Claims => ({
  ...claims,
  agents: { ...agents, ...(turns !== undefined && { turns: safeTurns(turns) }), ...(picked !== undefined && { picked: picked.flatMap((pick) => safePick(pick) ?? []) }) },
});

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** One person from a saved entry, or none. Before the sentence had two blanks, there was one box for it: `how`. */
function toKudo(saved: unknown): Kudo[] {
  const { how, ...kudo } = isRecord(saved) ? saved : {};
  const read = kudoSchema.safeParse(how === undefined ? kudo : { helpedWith: how, now: "", ...kudo }).data;
  return read ? [read] : [];
}

/**
 * What a submission has saved. Null before the first save, and for other kinds of homework. Each part is read alone, so
 * one that we can't read doesn't blank the others. The next save would lose them.
 */
export function toClaims(saved: unknown): Claims {
  const { agents, execution, ownership, collaboration, kudos } = isRecord(saved) ? saved : {};
  const { noOne, people } = isRecord(kudos) ? kudos : {};
  const named = (Array.isArray(people) ? people : []).flatMap(toKudo).slice(0, MAX_KUDOS);
  return {
    agents: agentsSchema.safeParse(agents).data ?? EMPTY,
    execution: claimSchema.safeParse(execution).data ?? EMPTY,
    ownership: claimSchema.safeParse(ownership).data ?? EMPTY,
    collaboration: claimSchema.safeParse(collaboration).data ?? EMPTY,
    kudos: { noOne: noOne === true && named.length === 0, people: named },
  };
}

/** One that is turned in. */
export type Entry = { submissionId: string; week: number; claims: Claims };

/** Homework they turned in here, as a link. Only the fellow, and the TAs and instructors of the track can open it. */
const OWN_WORK = /^\/homework\/review\/[\w-]{1,100}$/;
export const workLink = (submissionId: string) => `/homework/review/${submissionId}`;
export const isWorkLink = (text: string) => OWN_WORK.test(text.trim());

/** The link as an address that is safe to put on a page, or null. */
export function safeLink(text: string): string | null {
  if (isWorkLink(text)) return text.trim();
  try {
    const url = new URL(text.trim());
    return url.protocol === "https:" && url.hostname.includes(".") && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

const isBlank = (text: string) => text.trim() === "";

/** The ones with something in them. A line they added and never used doesn't count. */
export const namedKudos = ({ people }: Kudos) => people.filter(({ who, helpedWith, now }) => !isBlank(who + helpedWith + now));

/** One of them as the sentence. Someone who typed the period too doesn't get two. */
export function kudoSentence({ who, helpedWith, now }: Kudo): string {
  const [name, help, change] = [who, helpedWith, now].map((text) => text.trim().replace(/[.,;\s]+$/, "") || "___");
  return `${name} helped me with ${help}, and now ${change}${/[!?]$/.test(change!) ? "" : "."}`;
}

export const isEmptyEntry = (claims: Claims) => DIMENSIONS.every(({ id }) => isBlank(claims[id].text + claims[id].link)) && isBlank(claims.agents.turns ?? "") && !claims.agents.picked?.length && !claims.kudos.noOne && namedKudos(claims.kudos).length === 0;

/** What is missing in one part before it can be sent, or null. */
export function unfinishedClaim(claims: Claims, part: Dimension): string | null {
  const { name } = DIMENSIONS.find(({ id }) => id === part)!;
  const { text, link } = claims[part];
  if (isBlank(text)) return `${name} is still empty. Write a sentence or two there first.`;
  // A week with nothing strong to claim there may have nothing to link either.
  // Agents has no box for a link, so a broken one from before can't stop them.
  return part !== "agents" && !isBlank(link) && !safeLink(link) ? `The link for ${name} isn't a whole web address. It starts with https://.` : null;
}

/** What is missing before an entry can be turned in, or null. */
export function unfinishedEntry(claims: Claims): string | null {
  for (const { id } of DIMENSIONS) {
    const unfinished = unfinishedClaim(claims, id);
    if (unfinished) return unfinished;
  }
  const named = namedKudos(claims.kudos);
  if (!claims.kudos.noOne && named.length === 0) return "Say who helped you this week and how, or pick “No one this week”.";
  for (const { who, helpedWith, now } of named) {
    if (isBlank(who)) return "One of the people who helped you has no name yet.";
    if (isBlank(helpedWith)) return `Say what ${who.trim()} helped you with.`;
    if (isBlank(now)) return `Say what's different now that ${who.trim()} helped you.`;
  }
  return null;
}
