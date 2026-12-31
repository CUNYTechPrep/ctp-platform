import { Lock } from "lucide-react";
import Link from "next/link";

import { claudeNote, KeyLimits, KeyUse } from "@/components/ctp/key-limits";
import { QuotaGraph } from "@/components/ctp/quota-graph";
import { HomeworkTokenRows } from "@/components/homework/token-table";
import { VoiceNote, VoiceTable } from "@/components/homework/voice-table";
import { dayInUtc, dollars, monthQuota } from "@/lib/ai/code-use";
import type { HelpUse } from "@/lib/ai/help-use";
import { standing } from "@/lib/ai/key-dates";
import { partsOf, tokenAmount, type PromptLimit } from "@/lib/ai/limit-names";
import type { TeamLimits } from "@/lib/ai/own-keys";
import { total } from "@/lib/ai/tokens";

const HOUR = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric" });
const hourInNewYork = (date: Date) => HOUR.format(date).replace(/\u202f/g, " ");

/** How long one prompt can be, and where to read what to do about a longer one. */
const PromptLine = ({ prompt, name }: { prompt?: PromptLimit; /** Of the key, when there's more than one. */ name?: string }) =>
  prompt && (
    <p className="text-sm text-muted-foreground">
      One prompt{name && ` with key ${name}`} can have up to {tokenAmount(prompt.limit)}.{" "}
      <Link href="/docs/token-use#when-a-prompt-is-too-long" className="text-link underline underline-offset-4">
        What to do when it&apos;s too long
      </Link>
    </p>
  );

/** The limits of the keys of someone's teams, which everyone on the team shares. */
export function TeamLimitsSection({ teams }: { teams: TeamLimits[] }) {
  if (teams.length === 0) return null;
  const note = claudeNote(teams.flatMap(({ limits }) => limits.flatMap(({ parts }) => parts)));
  return (
    <section aria-labelledby="team-limits" className="grid min-w-0 gap-6">
      <div>
        <h2 id="team-limits" className="scroll-mt-20 font-heading text-xl font-semibold">
          {teams.length === 1 ? "Your team's keys" : "Your teams' keys"}
        </h2>
        <p className="max-w-prose text-sm text-muted-foreground">Everyone on the team shares these and sees them, and so do CTP staff. If one gets close to a limit, tell your TA or instructor.</p>
      </div>
      {teams.map(({ id, name, limits }) =>
        limits.map(({ names, parts }) => {
          const keys = new Intl.ListFormat("en").format(names);
          return (
            <div key={`${id} ${keys}`} className="grid min-w-0 gap-3">
              <h3 className="font-heading text-base font-semibold break-words">
                {name}: {keys}
              </h3>
              <KeyUse parts={parts} whose={`${keys} of ${name}`} />
            </div>
          );
        }),
      )}
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
    </section>
  );
}

/** What a fellow used of Claude's help and what's left. A page only has it for that fellow and staff. */
export function HelpUseSection({ use: { own, limits, tokens, voice, code, models }, now }: { use: HelpUse; now: Date }) {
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
          {own ? "Only you and CTP staff can see this." : "Nobody but this fellow and staff can see this."}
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
            <h3 className="font-heading text-base font-semibold">Coding this month</h3>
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
          {months.map(({ key: { id, name, prompt } }) => <PromptLine key={id} prompt={prompt} name={months.length > 1 ? name : undefined} />)}
          {months.map(({ key: { id, name, parts, can = [] } }) => {
            // The graph above is coding.
            if (!parts) return partsOf(can).some((part) => part !== "code") && <p key={id} className="text-sm text-muted-foreground">The other limits{months.length > 1 && ` of key ${name}`} aren&apos;t available right now.</p>;
            const others = parts.filter((part) => part.name !== "code");
            return others.length > 0 && <KeyLimits key={id} parts={others} label={`Other limits of key ${name}`} />;
          })}
        </div>
      )}

      {models !== null && (
        <div className="grid min-w-0 gap-4">
          <div>
            <h3 className="font-heading text-base font-semibold">Other models</h3>
            <p className="max-w-prose text-sm text-muted-foreground">
              {models === "unavailable" ? "These numbers aren't available right now. The key still works." : `What ${models.length > 1 ? "each key" : "the key"} used so far, and its limit for each part. Months and hours are in UTC.`}
            </p>
          </div>
          {models !== "unavailable" &&
            models.map((key) => {
              const note = claudeNote(key.parts ?? []);
              const about = standing(key, now);
              return (
                <div key={key.id} className="grid min-w-0 gap-3 rounded-lg border border-border p-4">
                  <p className="font-medium break-words">
                    Key {key.name} {about && <span className="text-sm font-normal text-muted-foreground">{about}.{key.state === "paused" && " Ask staff about it."}</span>}
                  </p>
                  {key.parts ? <KeyLimits parts={key.parts} label={`Limits of key ${key.name}`} /> : <p className="text-sm text-muted-foreground">These numbers aren&apos;t available right now.</p>}
                  {note && <p className="text-sm text-muted-foreground">{note}</p>}
                  <PromptLine prompt={key.prompt} />
                </div>
              );
            })}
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

      {voice.length > 0 && (
        <div className="grid min-w-0 gap-3">
          <div>
            <h3 className="font-heading text-base font-semibold">Voice for homework</h3>
            <p className="max-w-prose text-sm text-muted-foreground">Replies that were read out loud, and questions asked out loud. They aren&apos;t in the tokens.</p>
          </div>
          <VoiceTable label="Voice for each piece of homework" first="Homework" people={false} rows={voice.map(({ itemId, title, week, used }) => ({ key: itemId, name: title, more: `Week ${week}`, used }))} />
          <VoiceNote missing={voice.some(({ used }) => used.missing)} />
        </div>
      )}
    </section>
  );
}
