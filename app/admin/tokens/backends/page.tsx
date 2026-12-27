import type { Metadata } from "next";
import { forbidden } from "next/navigation";

import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { maySeeBackend, ownerOf } from "@/lib/ai/backends";
import { listPossibleOwners, readOwners } from "@/lib/ai/owner-rows";
import { platformKeyOf } from "@/lib/ai/platform-key";
import { readBackends } from "@/lib/ai/router-backends";
import { toKeyRows } from "@/lib/ai/router-key-rows";
import { listKeyHolders } from "@/lib/ai/router-keys";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";
import { can } from "@/lib/permissions";

import { TokensFrame } from "../tokens-frame";
import { BackendsView } from "./backends-view";

export const metadata: Metadata = { title: "Model backends | Tokens | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function BackendsPage() {
  const { user } = await requirePermission("/admin/tokens/backends", "admin.open");
  const actor = { id: user.id, admin: can(user, "router.accounts") };
  // Someone on staff who owns a backend sees that one here, and nothing about the others.
  if (!actor.admin && !user.ownsBackend) forbidden();
  const now = new Date();
  const router = routerWith(await readRuntimeEnv(), "CLASSROOM_ROUTER_BACKENDS_TOKEN");
  const [{ holders, owners, people, platformKey }, use, all] = await Promise.all([
    withViewer(async (_session, db) => ({ holders: await listKeyHolders(db, now, user), owners: await readOwners(db), people: await listPossibleOwners(db), platformKey: actor.admin ? await platformKeyOf(db) : null })),
    getCodeUse(),
    readBackends(router),
  ]);
  const everyKey = toKeyRows(use, holders, now);
  const backends = actor.admin || all.state !== "ok" ? all : { ...all, backends: all.backends.filter((backend) => maySeeBackend(actor, ownerOf(backend, owners))) };
  // The keys that are on their backend already, and the ones they could add to it.
  const theirs = new Set([...(backends.state === "ok" ? backends.backends.flatMap(({ account }) => account?.keys ?? []) : []), ...holders.flatMap(({ id, mine, keys, teamKeys = [] }) => (mine || id === user.id ? keys : teamKeys.filter((key) => key.mine).map(({ routerId }) => routerId)))]);
  return (
    <TokensFrame who={user} current="/admin/tokens/backends" title="Model backends" description={actor.admin ? "Where the money for Claude and the other models comes from, whose it is, how much there is each month, and what uses it." : "The backend you own: how much there is each month, and what uses it."}>
      <BackendsView backends={backends} keys={actor.admin ? everyKey : everyKey.filter(({ id }) => theirs.has(id))} owners={actor.admin ? owners : owners.filter(({ id }) => id === user.id)} people={people} actor={actor} platformKey={platformKey} />
    </TokensFrame>
  );
}
