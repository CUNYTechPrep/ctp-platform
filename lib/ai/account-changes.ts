// What an EPL partner sees of the audit log: the changes to the limits, the name and the owners of an account
// that's theirs. The entries are picked by their action and by the account, and put in words here, so an action
// that isn't in this file never gets to a partner. Whoever did it on staff is "CTP". Who was added to the account
// comes from its keys (partner-account.ts), because that list knows which cohorts the partner works with.
// Server only. The caller checks that the account is theirs.

import type { Db } from "../auth/store";
import { accountScope } from "../admin/audit-scopes";
import { fieldsOf, textIn, textsIn } from "../admin/audit-words";
import { NO_NAME } from "../profiles/name";
import { dollars } from "./code-use";

export const CHANGE_KINDS = { fellows: "Fellows and teams", limits: "Limits", owners: "Owners", name: "Name" } as const;
export type ChangeKind = keyof typeof CHANGE_KINDS;
export const isChangeKind = (value: unknown): value is ChangeKind => typeof value === "string" && Object.hasOwn(CHANGE_KINDS, value);

export type AccountChange = { /** Like 2027-03-01, without the time. */ day: string; kind: ChangeKind; text: string };
export type ChangeAt = Omit<AccountChange, "day"> & { at: Date };

const MOST = 200;
const SETTINGS = "router_backend.changed";
const OWN_LIMIT = "router_backend.owner_limit_changed";
const ADDED = "router_backend.owner_added";
const REMOVED = "router_backend.owner_removed";
const CHANGED = "router_backend.owner_changed";

/** Undefined when there's nothing about it in the entry. */
const amountIn = (fields: Record<string, unknown>, name: string) => (fields[name] === null || typeof fields[name] === "number" ? (fields[name] as number | null) : undefined);
const setTo = (whose: string, amount: number | null) => (amount === null ? `took away ${whose} limit` : `set ${whose} limit to ${dollars(amount)} a month`);

/** `since` is when the reader became an owner. What was before isn't for them. */
export async function loadAccountChanges(db: Db, account: string, { userId, since }: { userId: string; since: Date }): Promise<ChangeAt[]> {
  const rows = await db.auditLog.findMany({
    where: { scopes: { has: accountScope(account) }, createdAt: { gte: since }, OR: [{ action: { in: [SETTINGS, OWN_LIMIT, CHANGED] }, targetType: "router_backend", targetId: account }, { action: { in: [ADDED, REMOVED] }, targetType: "user", metadata: { path: ["backend"], equals: account } }] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MOST,
    select: { action: true, actorId: true, targetId: true, metadata: true, createdAt: true },
  });
  const owners = [...new Set(rows.flatMap(({ action, actorId, targetId }) => (action === OWN_LIMIT ? (actorId ?? []) : action === SETTINGS || action === CHANGED ? [] : targetId)))];
  const people = new Map((await db.user.findMany({ where: { id: { in: owners }, status: { not: "CLOSED" } }, select: { id: true, name: true } })).map(({ id, name }) => [id, name.trim() || NO_NAME]));
  const owner = (id: string | null, you: string) => (id === userId ? you : (people.get(id ?? "") ?? "an owner whose account is gone"));
  const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);
  return rows.flatMap(({ action, actorId, targetId, metadata, createdAt: at }): ChangeAt[] => {
    const fields = fieldsOf(metadata);
    // Who had it before isn't for them.
    if (action === CHANGED) return textsIn(fields, "toUsers").includes(userId) ? [{ at, kind: "owners", text: "CTP made you the owner" }] : [];
    if (action === ADDED) return [{ at, kind: "owners", text: `CTP made ${owner(targetId, "you")} an owner` }];
    if (action === REMOVED) return [{ at, kind: "owners", text: `CTP removed ${owner(targetId, "you")} as an owner` }];
    if (action === OWN_LIMIT) {
      const amount = amountIn(fields, "limit");
      return amount === undefined ? [] : [{ at, kind: "limits", text: `${capital(owner(actorId, "you"))} ${setTo("the owner's", amount)}` }];
    }
    const set = fieldsOf(fields.set);
    const [amount, name] = [amountIn(set, "limit"), textIn(set, "name")];
    return [
      ...(amount === undefined ? [] : [{ at, kind: "limits" as const, text: `CTP ${setTo("its", amount)}` }]),
      ...(name && !name.startsWith("sk-") ? [{ at, kind: "name" as const, text: `CTP named the account ${name}` }] : []),
    ];
  });
}
