// The weekly self-advocacy entry: one claim for each dimension, each with a link
// that shows it. No server code, so the page can use it.

import { z } from "zod";

export const DIMENSIONS = [
  { id: "technical", name: "Technical" },
  { id: "ownership", name: "Ownership" },
  { id: "collaboration", name: "Collaboration" },
] as const;
export type Dimension = (typeof DIMENSIONS)[number]["id"];

/** What a claim can show. Everyone starts at FE1, so nobody claims that one. */
export const LEVELS = ["FE2", "FE3", "FE4"] as const;
export type Level = (typeof LEVELS)[number];
export const isLevel = (value: string): value is Level => (LEVELS as readonly string[]).includes(value);

export const MAX_CLAIM_CHARS = 1_000;
export const MAX_LINK_CHARS = 500;

/** `claiming` is false when they aren't going for a move there, and then there's no level. The link is as they typed it, so it may not be an address. */
const claimSchema = z.object({ level: z.enum(LEVELS).nullable(), text: z.string().max(MAX_CLAIM_CHARS), link: z.string().max(MAX_LINK_CHARS), claiming: z.boolean() }).strict();
/** All three, because it saves while they type. */
export const claimsSchema = z.object({ technical: claimSchema, ownership: claimSchema, collaboration: claimSchema }).strict();
export type Claim = z.infer<typeof claimSchema>;
export type Claims = Record<Dimension, Claim>;

const EMPTY: Claim = { level: null, text: "", link: "", claiming: true };
export const NO_CLAIMS: Claims = { technical: EMPTY, ownership: EMPTY, collaboration: EMPTY };

/** What a submission has saved. Null before the first save, and for other kinds of homework. */
export const toClaims = (saved: unknown): Claims => claimsSchema.safeParse(saved).data ?? NO_CLAIMS;

/** One that is turned in. */
export type Entry = { submissionId: string; week: number; claims: Claims };

/** The link as an address that is safe to put on a page, or null. */
export function safeLink(text: string): string | null {
  try {
    const url = new URL(text.trim());
    return url.protocol === "https:" && url.hostname.includes(".") && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/** What is missing before an entry can be turned in, or null. */
export function unfinishedEntry(claims: Claims): string | null {
  for (const { id, name } of DIMENSIONS) {
    const { level, text, link, claiming } = claims[id];
    if (text.trim() === "") return `${name} is still empty. Write a sentence or two there first.`;
    if (claiming && !level) return `Pick the level that your ${name} claim shows.`;
    if ((claiming || link.trim() !== "") && !safeLink(link)) return `${name} needs a link that shows it. It starts with https://.`;
  }
  return null;
}
