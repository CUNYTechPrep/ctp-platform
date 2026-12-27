import type { Metadata } from "next";

import { roomFor } from "@/lib/ai/backends";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { keyMaker, routerWith } from "@/lib/ai/create-router-key";
import { canCheck } from "@/lib/ai/limit-names";
import { codeUseSeen, keysInWords, keysSeenBy } from "@/lib/ai/keys-seen";
import { getBackends } from "@/lib/ai/router-backends";
import { listKeyHolders } from "@/lib/ai/router-keys";
import { readRouterLimits } from "@/lib/ai/router-limits";
import { canAny, KEY_PERMISSIONS } from "@/lib/admin/scope";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";
import { canMix } from "@/lib/ai/model-grants";
import { can } from "@/lib/permissions";

import { CodeUseView } from "../code-use-view";
import { TokensFrame } from "../tokens-frame";

export const metadata: Metadata = { title: "Keys | Tokens | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

export default async function KeysPage() {
  const { user } = await requirePermission("/admin/tokens/keys", "tokens.view");
  const now = new Date();
  const env = await readRuntimeEnv();
  const [holders, everyKey, limits, backends, mixes] = await Promise.all([withViewer((_session, db) => listKeyHolders(db, now, user)), getCodeUse(), readRouterLimits(routerWith(env, "CLASSROOM_ROUTER_LIMITS_TOKEN")), getBackends(), canMix(routerWith(env, "CLASSROOM_ROUTER_USAGE_TOKEN"))]);
  // An older router has no limits for one key, and can't say what a change would do.
  const checks = canCheck(limits);
  const seen = keysSeenBy(user, holders);
  const keys = canAny(user, KEY_PERMISSIONS);
  return (
    <TokensFrame who={user} current="/admin/tokens/keys" title="Keys" description={`${keysInWords(seen)} Create a key here, or stop one.`}>
      <CodeUseView mixes={mixes} use={codeUseSeen(everyKey, seen)} people={seen.people} all={seen.all} called={seen.called} now={now} canCreate={keys && keyMaker(env) !== null} canStop={keys && routerWith(env, "CLASSROOM_ROUTER_PAUSE_TOKEN") !== null} nobodys={can(user, "keys.staff")} prompt={(keys && limits.state === "ok" && limits.tokens?.find(({ name }) => name === "prompt")) || null} limits={keys && checks && limits.state === "ok" ? limits.limits : null} room={{ CODE: roomFor(backends, "claude_code") ?? undefined, MODELS: roomFor(backends, "claude") ?? undefined }} checks={checks || backends.state === "ok"} />
    </TokensFrame>
  );
}
