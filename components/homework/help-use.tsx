import { Lock } from "lucide-react";
import Link from "next/link";

import { QuotaGraph } from "@/components/homework/quota-graph";
import { HomeworkTokenRows } from "@/components/homework/token-table";
import { dayInUtc, dollars, monthQuota } from "@/lib/ai/code-use";
import type { HelpUse } from "@/lib/ai/help-use";
import { standing } from "@/lib/ai/key-dates";
import { total } from "@/lib/ai/tokens";

const HOUR = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric" });
const hourInNewYork = (date: Date) => HOUR.format(date).replace(/\u202f/g, " ");

/** What a fellow used of Claude's help and what's left, on their profile. The page only has it for that fellow and staff. */
export function HelpUseSection({ use: { own, limits, tokens, code }, now }: { use: HelpUse; now: Date }) {
  const all = tokens.reduce((sum, { used }) => sum + total(used), 0);
  const months = code !== null && code !== "unavailable" ? code.map((key) => ({ key, quota: monthQuota(key, now) })) : [];
  return (
    <section aria-labelledby="ai-help" className="grid min-w-0 gap-6">
      <div>
        <h2 id="ai-help" className="scroll-mt-20 font-heading text-xl font-semibold">
          {own ? "Your AI help" : "AI help"}
        </h2>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Lock className="size-3.5 shrink-0" aria-hidden="true" />
          {own ? "Nobody but you and staff can see this part of your profile." : "Nobody but this fellow and staff can see this part of the profile."}
        </p>
        <p className="mt-2 text-sm">
          <Link href="/docs/token-use" className="text-link underline underline-offset-4">
            How to read this, and how to use fewer tokens
          </Link>
        </p>
      </div>

      <div className="grid min-w-0 gap-3">
        <div>
          <h3 className="font-heading text-base font-semibold">Today</h3>
          <p className="max-w-prose text-sm text-muted-foreground">
            These start over at midnight, New York time. Each problem has <Link href="/docs/ai-limits" className="text-link underline underline-offset-4">limits of its own</Link> too.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {limits.map(({ name, quota, times }) => (
            <QuotaGraph key={name} name={name} quota={quota} steps={times.map((at, index) => ({ at, used: index + 1 }))} amount={String} moment={hourInNewYork} again="at midnight" />
          ))}
        </div>
      </div>

      {code !== null && (
        <div className="grid min-w-0 gap-3">
          <div>
            <h3 className="font-heading text-base font-semibold">Claude Code this month</h3>
            {months.length === 0 && <p className="text-sm text-muted-foreground">These numbers aren&apos;t available right now. The key still works.</p>}
          </div>
          {months.length > 0 && (
            <div className={months.length > 1 ? "grid gap-4 sm:grid-cols-2" : "max-w-md"}>
              {months.map(({ key, quota }) => (
                <QuotaGraph key={key.id} name={months.length > 1 ? `Key ${key.name}` : "Budget"} quota={quota} amount={dollars} moment={dayInUtc} again={`on ${dayInUtc(quota.end)}`} />
              ))}
            </div>
          )}
          {months.map(({ key }) => standing(key, now) && (
            <p key={key.id} className="text-sm text-muted-foreground">
              {months.length > 1 ? `Key ${key.name}` : "The key"} {standing(key, now)}.{key.state === "paused" && " Ask staff about it."}
            </p>
          ))}
        </div>
      )}

      <div className="grid min-w-0 gap-3">
        <div>
          <h3 className="font-heading text-base font-semibold">Tokens for homework</h3>
          <p className="max-w-prose text-sm text-muted-foreground">
            {tokens.length === 0 ? "None used yet." : `${Math.round(all).toLocaleString("en-US")} so far.`} Tokens are the pieces of words that Claude read and wrote. The daily limits don&apos;t count them.
          </p>
        </div>
        {tokens.length > 0 && <HomeworkTokenRows items={tokens} />}
      </div>
    </section>
  );
}
