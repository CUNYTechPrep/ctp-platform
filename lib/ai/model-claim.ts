// One change at a time of which models a person or a team may use (docs/ai.md). The change asks the router in between, and
// a request has one database connection, so it can't keep a transaction open for that. It has a row for a minute instead.
// Server only.

import type { Prisma } from "../../generated/prisma/client";
import type { Db } from "../auth/store";
import type { KeyOwner } from "./create-router-key";

/** Longer than one question to the router takes. A change that goes on longer says so before each one. */
const HOLD_MS = 60_000;
const LOOK_AGAIN_MS = 400;
/** How long the second one waits for the first. */
export const PATIENCE_MS = 15_000;

const idOf = (owner: KeyOwner) => ("teamId" in owner ? `team:${owner.teamId}` : `user:${owner.userId}`);
const until = () => new Date(Date.now() + HOLD_MS);

export type Claim = {
  /** For another minute. False when it took too long, and someone else can have it by now. */
  keep: () => Promise<boolean>;
  /** Ends it in the transaction that saves the change. False when it isn't ours anymore, and then nothing may be saved. */
  finish: (tx: Prisma.TransactionClient) => Promise<boolean>;
  release: () => Promise<void>;
};

/** Waits for a change that's going on. Null when that takes too long. */
export async function claimModels(db: Db, owner: KeyOwner, patience = PATIENCE_MS): Promise<Claim | null> {
  const [id, token, giveUp] = [idOf(owner), crypto.randomUUID(), Date.now() + patience];
  const mine = () => ({ owner: id, token, until: { gt: new Date() } });
  for (;;) {
    const got = await db.$transaction(async (tx) => {
      // The same lock as linkKey, so a key moves before we read whose it is, or not until we're done.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('router_keys'))::text`;
      const over = await tx.modelChange.updateMany({ where: { owner: id, until: { lte: new Date() } }, data: { token, until: until() } });
      return over.count === 1 || (await tx.modelChange.createMany({ data: { owner: id, token, until: until() }, skipDuplicates: true })).count === 1;
    });
    if (got) break;
    if (Date.now() + LOOK_AGAIN_MS > giveUp) return null;
    await new Promise<void>((done) => setTimeout(done, LOOK_AGAIN_MS));
  }
  return {
    keep: async () => (await db.modelChange.updateMany({ where: mine(), data: { until: until() } })).count === 1,
    finish: async (tx) => (await tx.modelChange.deleteMany({ where: mine() })).count === 1,
    // Without this it ends by itself in a minute.
    release: async () => void (await db.modelChange.deleteMany({ where: { owner: id, token } }).catch(() => null)),
  };
}

/** Whether someone is changing the models of one of these. Ask while you have the router_keys lock. */
export const isChanging = async (tx: Prisma.TransactionClient, owners: readonly KeyOwner[]) => (await tx.modelChange.count({ where: { owner: { in: owners.map(idOf) }, until: { gt: new Date() } } })) > 0;
