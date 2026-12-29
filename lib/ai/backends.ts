// Where the money for the models goes, in the words of staff's pages. A backend is one of the
// router's accounts at Anthropic, Workers AI or ElevenLabs. No server code, so the forms and
// their stories can use it.

import { limitAmount } from "./limit-names";

/** What an account can be the one for. A key with an account of its own uses that one for all three. */
export const USE_NAMES = { claude_code: "Claude Code", claude: "Fellows' app keys", batch: "Batches" } as const;
export type Use = keyof typeof USE_NAMES;
/** In the middle of a sentence. */
export const useInText = (use: Use) => (use === "claude_code" ? USE_NAMES[use] : USE_NAMES[use].toLowerCase());
export const USE_ORDER = Object.keys(USE_NAMES) as Use[];

export type Unit = "usd" | "credits";
/** Only an account at Anthropic has these. */
export type Account = { /** Someone else than CTP owns it. The router calls all of these a partner's: only keys that were given it use it. */ partner: boolean; /** The router's ids of the keys that staff gave it. */ keys: string[]; failover: string | null; failoverMax: number | null; failoverReady: boolean; /** For one that isn't CTP's: an Admin lets it go on with one of CTP's, who pays from there. Null when the router can't do that yet. */ failoverAllowed: boolean | null; /** What it used past its own limit this month. */ failoverUsed: number | null };
export type Backend = {
  id: string;
  name: string | null;
  unit: Unit;
  /** Whether the router has its key. */
  ready: boolean;
  uses: Use[];
  limit: number | null;
  ownerLimit: number | null;
  /** The lower one of the two. */
  holds: number | null;
  /** From how many percent on it warns. */
  warn: number;
  used: number;
  /** When the limit is reached at this pace, if that's this month. */
  runsOut: string | null;
  account: Account | null;
  /** What all keys could spend in a month. Null is without an end. */
  keysTotal: number | null;
  /** The limit and what the failover adds. */
  withFailover: number | null;
  /** False when a key has no monthly limit, because then there's no total to compare. */
  checked: boolean;
  over: number;
  near: boolean;
  onlyWithFailover: boolean;
  keysWithoutLimit: number;
};
export type Backends = { state: "off" } | { state: "unavailable" } | { state: "ok"; backends: Backend[]; uses: Record<Use, string> };

export const MAIN_ACCOUNT = "anthropic:main";
const NAMES: Record<string, string> = { [MAIN_ACCOUNT]: "Main Anthropic account", "workers-ai": "Workers AI", elevenlabs: "ElevenLabs" };
/** Without a name from staff, the part of the id that says which one it is. */
export const backendName = ({ id, name }: { id: string; name?: string | null }) => name ?? NAMES[id] ?? `Anthropic account ${id.split(":")[1] ?? id}`;
/** Someone who owns a backend, or could. */
export type OwnerPerson = { id: string; name: string; /** Their email. It tells two people with one name apart. */ handle: string; kind: "STAFF" | "PARTNER" };
export type OwnerKind = OwnerPerson["kind"];
/** Whose backend a key uses, for whoever uses the key. OTHER is one that isn't CTP's and that has no owner here, like after they left. */
export type ToldOwner = OwnerKind | "OTHER";
export const OWNER_IN_WORDS: Record<ToldOwner, string> = { PARTNER: "An EPL partner", STAFF: "Someone on staff", OTHER: "Someone other than CTP" };
/** What we don't show an owner, they may still find in their own account at the provider. It depends on the provider and on the settings there. */
export const MAY_READ = "but they may be able to read your prompts and the answers through their AI provider.";
export type OwnerRow = OwnerPerson & { backend: string; /** False without the role or with a suspended account. Then they don't count as its owner. */ active: boolean };
/** Every backend has one owner. SEVERAL is from before that, until staff pick one. NONE is one that isn't CTP's, and whose owner left. */
export type OwnedBy = { kind: "CTP" } | { kind: "STAFF" | "PARTNER"; person: OwnerPerson } | { kind: "SEVERAL"; people: OwnerPerson[] } | { kind: "NONE" };

/** What the router says and what we know together. A backend that everyone can use is always CTP's. */
export function ownerOf({ id, account }: Pick<Backend, "id" | "account">, rows: readonly OwnerRow[]): OwnedBy {
  if (!account?.partner) return { kind: "CTP" };
  const people = rows.filter(({ backend, active }) => backend === id && active).map(({ id, name, handle, kind }): OwnerPerson => ({ id, name, handle, kind }));
  const [person] = people;
  return !person ? { kind: "NONE" } : people.length === 1 ? { kind: person.kind, person } : { kind: "SEVERAL", people };
}
export const OWNER_KINDS = { STAFF: "CTP staff", PARTNER: "EPL partner" } as const;
export const ownerText = (owned: OwnedBy) => (owned.kind === "CTP" ? "CTP" : owned.kind === "NONE" ? "Needs an owner" : owned.kind === "SEVERAL" ? new Intl.ListFormat("en", { type: "conjunction" }).format(owned.people.map(({ name }) => name)) : `${owned.person.name}, ${OWNER_KINDS[owned.kind]}`);
/** Which owner a page showed, so nobody changes one they haven't seen. */
export const ownerMark = (owned: OwnedBy) => ("person" in owned ? `${owned.kind} ${owned.person.id}` : "people" in owned ? owned.people.map(({ id }) => id).sort().join() : owned.kind);

/** `admin` has router.accounts. */
export type BackendActor = { id: string; admin: boolean };
const isTheirs = (actor: BackendActor, owned: OwnedBy) => owned.kind === "STAFF" && owned.person.id === actor.id;
/** May change its limits and take keys off it. A backend of someone on staff is only for them to change. */
export const mayChangeBackend = (actor: BackendActor, owned: OwnedBy) => (owned.kind === "STAFF" ? isTheirs(actor, owned) : owned.kind !== "NONE" && actor.admin);
/** May put keys on it. Admins do that on every backend that has an owner, and its limits hold all the same. */
export const mayAddKeys = (actor: BackendActor, owned: OwnedBy) => owned.kind !== "NONE" && (actor.admin || isTheirs(actor, owned));
export const mayChangeOwner = (actor: BackendActor, owned: OwnedBy) => actor.admin || isTheirs(actor, owned);
export const maySeeBackend = (actor: BackendActor, owned: OwnedBy) => actor.admin || isTheirs(actor, owned);

export const unitOf = (id: string): Unit => (id === "elevenlabs" ? "credits" : "usd");

/** How all keys together fit in a backend after a change. "over" and "no_monthly_limit" stop the change. */
export type Fit = { backend: string; name: string; kind: "over" | "no_monthly_limit" | "still_over" | "near" | "only_with_failover"; keysTotal: number | null; limit: number | null; withFailover: number | null; over: number };

export function fitInWords({ backend, name, kind, keysTotal, limit, withFailover, over }: Fit): string {
  const amount = (value: number | null) => (value === null ? "any amount" : limitAmount(value, unitOf(backend)));
  switch (kind) {
    case "over":
      return `${name}: all keys together could use ${amount(keysTotal)} a month. It has ${amount(withFailover)}, so that's ${amount(over)} too much.`;
    case "no_monthly_limit":
      return `${name}: a key could use the Claude models without a monthly limit, so nothing keeps all keys within its ${amount(limit)}.`;
    case "still_over":
      return `${name}: all keys together could use ${amount(keysTotal)} a month, which is ${amount(over)} more than it has. Everything on it stops when its ${amount(withFailover)} is used.`;
    case "only_with_failover":
      return `${name}: all keys together could use ${amount(keysTotal)} a month. Its own limit is ${amount(limit)}, so the rest would come from its failover.`;
    case "near":
      return `${name}: all keys together could use ${amount(keysTotal)} of its ${amount(withFailover)} a month.`;
  }
}

/** What a backend's own numbers say now, in the same words. Null when it all fits. */
export function fitOf({ id, name, keysTotal, holds, withFailover, over, near, onlyWithFailover, checked }: Backend): Fit | null {
  const kind = over > 0 ? "still_over" : onlyWithFailover ? "only_with_failover" : near ? "near" : holds !== null && !checked ? "no_monthly_limit" : null;
  return kind && { backend: id, name: backendName({ id, name }), kind, keysTotal, limit: holds, withFailover, over };
}

/** "Main Anthropic account has room for $40.00 a month more in limits." Null without a limit to compare with. */
export function roomFor(backends: Backends, use: Use): string | null {
  const backend = backends.state === "ok" && backends.backends.find(({ id }) => id === backends.uses[use]);
  if (!backend || !backend.checked || backend.withFailover === null || backend.keysTotal === null) return null;
  return `${backendName(backend)} has room for limits of ${limitAmount(Math.max(backend.withFailover - backend.keysTotal, 0), backend.unit)} a month more.`;
}
