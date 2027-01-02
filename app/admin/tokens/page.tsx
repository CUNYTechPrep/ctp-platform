import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { BackendTrouble } from "@/components/ctp/backend-trouble";
import { OnThisPage } from "@/components/ctp/on-this-page";
import { readBrought } from "@/lib/ai/brought-backends";
import { FOR_STAFF, troublesOf } from "@/lib/ai/brought-trouble";
import { getCodeUse } from "@/lib/ai/classroom-router-usage";
import { routerWith } from "@/lib/ai/create-router-key";
import { codeUseSeen, keysSeenBy, usageSeen } from "@/lib/ai/keys-seen";
import { getBackends } from "@/lib/ai/router-backends";
import { listKeyHolders } from "@/lib/ai/router-keys";
import { readRouterDays, readRouterUsage } from "@/lib/ai/router-usage";
import { loadPlatformTokens } from "@/lib/ai/token-use";
import { toUsageFilters, usageHref } from "@/lib/ai/usage-table";
import { loadPlatformVoice } from "@/lib/ai/voice-use";
import { requirePermission, withViewer } from "@/lib/auth/session";
import { readRuntimeEnv } from "@/lib/env";
import { can } from "@/lib/permissions";

import { AccountsLink } from "./accounts-link";
import { HomeworkUseView } from "./homework-use-view";
import { OverviewView } from "./overview-view";
import { TokensFrame } from "./tokens-frame";
import { UsageView } from "./usage-view";
import { PeriodLinks } from "./used-table";

export const metadata: Metadata = { title: "Use | AI | CTP Engineering Platform" };

export const dynamic = "force-dynamic";

/** What the AI used: every key together, then what each one used, then what the platform itself asked for. The days are the same for all three. */
export default async function TokensPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requirePermission("/admin/tokens", "tokens.view");
  const params = await searchParams;
  const filters = toUsageFilters(params);
  // The boxes send every choice, also the empty ones. This way a filter and a line that was pressed have the same address.
  const asked = new URLSearchParams(Object.entries(params).flatMap(([name, value]) => [value ?? []].flat().map((each) => [name, each])));
  if (asked.size > 0 && usageHref(filters) !== `/admin/tokens?${asked}`) redirect(usageHref(filters));
  const { days: period } = filters;
  const now = new Date();
  const env = await readRuntimeEnv();
  const handles = can(user, "router.accounts");
  const [{ holders, tokens, voice }, use, days, usage, backends, brought] = await Promise.all([
    withViewer(async (_session, db) => {
      const [holders, tokens, voice] = await Promise.all([listKeyHolders(db, now, user), loadPlatformTokens(db, user, period, now), loadPlatformVoice(db, user, period, now)]);
      return { holders, tokens, voice };
    }),
    getCodeUse(),
    readRouterDays(env, period),
    readRouterUsage(env, period),
    getBackends(),
    handles ? readBrought(routerWith(env, "CLASSROOM_ROUTER_BACKENDS_TOKEN"), null) : null,
  ]);
  const seen = keysSeenBy(user, holders);
  return (
    <TokensFrame who={user} current="/admin/tokens" title="AI use" description="What the models used, and the keys close to a limit. It counts tokens and voice, never what anyone wrote or said.">
      <div className="flex flex-col gap-10">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
          <PeriodLinks period={period} href={(count) => usageHref({ ...filters, days: count })} />
          <OnThisPage parts={[["all-keys", "All keys"], ["usage", "Each key"], ["platform-ai", "Platform AI"]]} />
        </div>
        {brought?.state === "ok" && <BackendTrouble troubles={troublesOf(brought.backends)} words={FOR_STAFF} hrefOf={(short) => `/admin/tokens/backends#backend-${short}`} />}
        <div id="all-keys" className="scroll-mt-20">
          <OverviewView usage={days} use={use} seen={codeUseSeen(use, seen)} all={seen.all} called={seen.called} people={seen.people} period={period} now={now} />
          {handles && <AccountsLink backends={backends} />}
        </div>
        <section aria-labelledby="usage" className="grid min-w-0 gap-4">
          <div>
            <h2 id="usage" className="scroll-mt-20 font-heading text-xl font-semibold">Each key</h2>
            <p className="max-w-prose text-muted-foreground">{seen.all ? "What every key used, the platform's own too." : `What ${seen.called} used.`} Pick what the table is for, and press a name to see what&apos;s in it.</p>
          </div>
          <UsageView usage={usageSeen(usage, seen)} people={seen.people} filters={filters} />
        </section>
        <section aria-labelledby="platform-ai" className="grid min-w-0 gap-4">
          <div>
            <h2 id="platform-ai" className="scroll-mt-20 font-heading text-xl font-semibold">Platform AI</h2>
            <p className="max-w-prose text-muted-foreground">What the platform&apos;s own AI used, in the homework and on the teams&apos; Planning boards.</p>
          </div>
          <HomeworkUseView tokens={tokens} voice={voice} period={period} all={can(user, "use.everyone")} />
        </section>
      </div>
    </TokensFrame>
  );
}
