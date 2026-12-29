// What stops a backend that a partner brought, and how each of the people who can do something about it reads that (docs/ai.md).

import { dayInNewYork } from "./key-dates";

/** The provider refuses the key, everything for this month is used, or CTP turned it off. */
export type TroubleKind = "key" | "limit" | "off";
export type Trouble = { kind: TroubleKind; /** Like 2027-03-02. Only for a refused key, and null when the router didn't say. */ since: string | null };
export type NamedTrouble = Trouble & { short: string; name: string };

type Known = { status: string; /** What the provider said last. Null when nothing asked it yet. */ lastCheck: { at: string | null; works: boolean | null } | null; used: number; limit: number | null; ownerLimit: number | null };

/** The first thing to fix, or null. One that never worked yet, like without models, says so itself. */
export function troubleOf({ status, lastCheck, used, limit, ownerLimit }: Known): Trouble | null {
  if (status === "off") return { kind: "off", since: null };
  if (status !== "ready") return null;
  if (lastCheck?.works === false) return { kind: "key", since: lastCheck.at && dayInNewYork(new Date(lastCheck.at)) };
  const most = Math.min(limit ?? Infinity, ownerLimit ?? Infinity);
  return used >= most ? { kind: "limit", since: null } : null;
}

export const troublesOf = (backends: readonly (Known & { short: string; name: string })[]): NamedTrouble[] => backends.flatMap((backend) => { const trouble = troubleOf(backend); return trouble ? [{ short: backend.short, name: backend.name, ...trouble }] : []; });

/** For the partner who owns it. */
export const FOR_OWNER: Record<TroubleKind, string> = {
  key: "Your provider doesn't take this key anymore, so its models don't work for anyone. Put in a new key.",
  limit: "It's at its limit for this month, so its models don't work until next month. You can change your own limit, and CTP can change theirs.",
  off: "CTP turned it off, so its models don't work for anyone. Ask CTP about it.",
};
/** For staff who handle the backends. */
export const FOR_STAFF: Record<TroubleKind, string> = {
  key: "The provider doesn't take its key anymore, so its models don't work for anyone. Only the partner can put in a new one, so tell them.",
  limit: "It's at its limit for this month, so its models don't work until next month or until the limit is higher.",
  off: "CTP turned it off, so its models don't work for anyone.",
};
/** For a fellow on the project. They can't change any of it. */
export const FOR_FELLOW: Record<TroubleKind, string> = {
  key: "Its models don't work right now, because the partner's AI provider doesn't take the partner's key. The partner sees that too.",
  limit: "Its models don't work until next month, because everything for this month is used.",
  off: "CTP turned it off, so its models don't work right now. Ask staff about it.",
};
