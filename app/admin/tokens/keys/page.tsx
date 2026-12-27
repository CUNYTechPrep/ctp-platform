import type { Metadata } from "next";

import { roomFor } from "@/lib/ai/backends";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { keyMaker, routerWith } from "@/lib/ai/create-router-key";
import { canCheck } from "@/lib/ai/limit-names";
import { codeUseSeen, keysSeenBy } from "@/lib/ai/keys-seen";
import { getBackends } from "@/lib/ai/router-backends";
import { listKeyHolders } from "@/lib/ai/router-keys";
import { readRouterLimits } from "@/lib/ai/router-limits";
import { canAny, KEY_PERMISSIONS } from "@/lib/admin/scope";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";
import { can } from "@/lib/permissions";
import { teamsToPick } from "@/lib/teams/service";

import { CodeUseView } from "../code-use-view";
import { TokensFrame } from "../tokens-frame";

export const metadata: Metadata = { title: "Keys | Tokens | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function KeysPage() {
  const { user } = await requirePermission("/admin/tokens/keys", "tokens.view");
  const now = new Date();
  const env = await readRuntimeEnv();
  const [[holders, teams], everyKey, limits, backends] = await Promise.all([withViewer((_session, db) => Promise.all([listKeyHolders(db, now, user), teamsToPick(db, user)])), getCodeUse(), readRouterLimits(routerWith(env, "CLASSROOM_ROUTER_LIMITS_TOKEN")), getBackends()]);
  // An older router has no limits for one key, and can't say what a change would do.
  const checks = canCheck(limits);
  const seen = keysSeenBy(user, holders);
  const keys = canAny(user, KEY_PERMISSIONS);
  return (
    <TokensFrame who={user} current="/admin/tokens/keys" title="Keys" description={`${seen.all ? "Who has which key, and what it used this month." : "${seen.called[0]!.toUpperCase()}${seen.called.slice(1)}, and what each used this month."} Create a key here, or stop one.`}>
      <CodeUseView use={codeUseSeen(everyKey, seen)} people={seen.people} teams={teams} all={seen.all} called={seen.called} now={now} canCreate={keys && keyMaker(env) !== null} canStop={keys && routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN") !== null} nobodys={can(user, "keys.staff")} prompt={(keys && limits.state === "ok" && limits.tokens?.find(({ name }) => name === "prompt")) || null} limits={keys && checks && limits.state === "ok" ? limits.limits : null} room={{ CODE: roomFor(backends, "claude_code") ?? undefined, MODELS: roomFor(backends, "claude") ?? undefined }} checks={checks || backends.state === "ok"} />
    </TokensFrame>
  );
}
