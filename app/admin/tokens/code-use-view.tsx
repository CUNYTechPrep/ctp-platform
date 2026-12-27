import { TriangleAlert } from "lucide-react";
import { Fragment } from "react";

import { claudeNote, KeyLimits } from "@/components/ctp/key-limits";
import { QuotaGraph } from "@/components/ctp/quota-graph";
import { badgeVariants } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dayInUtc, dollars, monthQuota, type CodeSpend, type CodeUse, type ModelKey } from "@/lib/ai/code-use";
import { lastDay, stopped, works } from "@/lib/ai/key-dates";
import { ownLimits, type RouterLimit, type TokenLimit } from "@/lib/ai/limit-names";
import { paceInWords } from "@/lib/ai/near-limit";
import type { KeyHolder, KeyKind } from "@/lib/ai/router-keys";
import type { TeamChoice } from "@/lib/teams/teams";

import { ChooseWho } from "./choose-who";
import { CreateKey } from "./create-key";
import { KeyLimitsButton } from "./key-limits-button";
import { PromptLimitButton } from "./prompt-limit";
import { StopKey } from "./stop-key";

/** What every Claude Code key spent this month, the ones nearest to their budget first. */
export function CodeUseView({ use, people, teams = [], all = true, called = "the keys you manage", now, canCreate = false, canStop = false, nobodys = true, prompt = null, limits = null, checks = false, room = {} }: { use: CodeUse; people: KeyHolder[]; /** The ones the reader can give a key to. */ teams?: TeamChoice[]; /** Whether `use` has every key, and not only the ones the reader manages. */ all?: boolean; /** What the reader's keys are called when it isn't every key. */ called?: string; now: Date; /** The platform can make keys in the router. */ canCreate?: boolean; /** It can pause them too. */ canStop?: boolean; /** They may handle the keys that are nobody's. */ nobodys?: boolean; /** The prompt limit for every key, when the platform can change it for one. */ prompt?: TokenLimit | null; /** The limits for every key, when the platform can give one key its own. */ limits?: RouterLimit[] | null; /** The router can say if a new key fits. */ checks?: boolean; /** What a new key of each kind can still take, in words. */ room?: Partial<Record<KeyKind, string>> }) {
  return (
    <section aria-labelledby="code-use" className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="code-use" className="font-heading text-xl font-semibold">Claude Code this month</h2>
          <p className="text-muted-foreground">
            {use.state === "off"
              ? "These numbers aren't set up yet. They need the address and a token of the classroom router."
              : use.state === "unavailable"
                ? "The classroom router didn't answer, so these numbers aren't available. Try again in a minute."
                : use.keys.length === 0
                  ? all ? "The classroom router has no keys for Claude Code yet." : `None of ${called} is for Claude Code.`
                  : "In dollars, for each key. It can be a minute behind."}
          </p>
        </div>
        {canCreate && <CreateKey people={people.filter((person) => person.as !== null && person.mine)} now={now} checks={checks} room={room} />}
      </div>
      {use.state === "ok" && use.keys.length > 0 && <Keys keys={use.keys} people={people} all={all} now={now} canStop={canStop} nobodys={nobodys} prompt={prompt} limits={limits} />}
      {use.state === "ok" && use.models.length > 0 && <ModelKeys keys={use.models} people={people} teams={teams} now={now} canStop={canStop} nobodys={nobodys} prompt={prompt} limits={limits} />}
    </section>
  );
}

/** How much of its budget a key used. A budget of 0 has nothing left. */
const share = ({ used, limit }: CodeSpend) => (limit > 0 ? Math.min(used / limit, 1) : 1);

const holderOf = (people: KeyHolder[], routerId: string) => people.find(({ keys }) => keys.includes(routerId)) ?? null;

/** Keys that don't work anymore stay in the tables, under the ones that do. */
const stoppedLast = (a: ModelKey, b: ModelKey, now: Date) => Number(works(b, now)) - Number(works(a, now));

/** Only for a key with a limit that isn't the one for every key, and then which ones. */
function OwnLimits({ of: { parts, prompt }, general }: { of: ModelKey; /** The limits for every key, when we have them. */ general: RouterLimit[] | null }) {
  const own = ownLimits({ parts, prompt }, general);
  return (
    own.length > 0 && (
      <span className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm whitespace-normal text-muted-foreground">
        <span className={badgeVariants({ variant: "outline" })}>Own limits</span>
        <span>{own.join(", ")}</span>
      </span>
    )
  );
}

/** A row of its own under a key, with what it used of each part. A key for Claude Code alone has that in its own row. */
function Parts({ of: { name, parts }, columns }: { of: ModelKey; columns: number }) {
  // Every key has the same limits, so the parts it never used only take up room.
  const used = parts?.filter((part) => part.used > 0) ?? [];
  const unused = parts?.filter((part) => part.used === 0) ?? [];
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={columns} className="pt-0 pb-4 whitespace-normal">
        {/* On a phone the table is wider than the screen, and a bar that's cut off looks full. */}
        <div className="grid gap-3 max-sm:max-w-[calc(100vw-7rem)]">
          {!parts && <p className="text-sm text-muted-foreground">The classroom router didn&apos;t say what this key used, or its limits.</p>}
          {used.length > 0 && <KeyLimits parts={used} label={`Limits of key ${name}`} />}
          {unused.length > 0 && (
            <details className="text-sm">
              <summary className="w-fit cursor-pointer rounded-sm text-muted-foreground">
                {used.length > 0 ? `${unused.length} more, not used` : "Nothing used"}
                <span className="sr-only"> with key {name}</span>. Show the limits
              </summary>
              <div className="pt-3">
                <KeyLimits parts={unused} label={`Limits of key ${name} for what it didn't use`} />
              </div>
            </details>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}

/** The keys for the other models. They have a limit for each part, and no total. */
function ModelKeys({ keys, people, teams, now, canStop, nobodys, prompt, limits }: { keys: ModelKey[]; people: KeyHolder[]; teams: TeamChoice[]; now: Date; canStop: boolean; nobodys: boolean; prompt: TokenLimit | null; limits: RouterLimit[] | null }) {
  const rows = keys.map((key) => ({ key, who: holderOf(people, key.id) })).sort((a, b) => stoppedLast(a.key, b.key, now) || (a.who?.name ?? "").localeCompare(b.who?.name ?? "") || a.key.name.localeCompare(b.key.name));
  const note = claudeNote(keys.flatMap(({ parts }) => parts ?? []));
  return (
    <div className="mt-4 grid min-w-0 gap-3">
      <div>
        <h3 id="model-keys" className="font-heading text-base font-semibold">Keys for the models</h3>
        <p className="text-sm text-muted-foreground">They don&apos;t work for Claude Code, and each part has its own limit. Each key shows what it used so far{note ? ". " : "."}{note}</p>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label="Keys for the models" tabIndex={0}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Who</TableHead>
              <TableHead scope="col">Key</TableHead>
              <TableHead scope="col">Last day</TableHead>
              <TableHead scope="col"><span className="sr-only">Change</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ key, who }) => {
              const team = who?.teamKeys?.find(({ routerId }) => routerId === key.id);
              const mine = team?.mine ?? who?.mine ?? nobodys;
              return (
              <Fragment key={key.id}>
                <TableRow className="border-0">
                  <TableHead scope="row" className="h-auto min-w-40 py-2 whitespace-normal text-foreground">{who ? who.name : "Not linked to anyone"}</TableHead>
                  <TableCell>
                    {key.name} <span className="text-muted-foreground">{stopped(key, now)}</span>
                    {team && <span className="mt-1 block text-sm whitespace-normal text-muted-foreground"><span className={badgeVariants({ variant: "outline" })}>Team</span> {team.name}</span>}
                    <OwnLimits of={key} general={limits} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{lastDay(key.expires)}</TableCell>
                  <TableCell className="space-x-2 text-right whitespace-nowrap">
                    {mine && <ChooseWho routerId={key.id} keyName={key.name} kind="MODELS" who={who} people={people.filter(({ mine }) => mine)} teams={teams} team={team ?? null} />}
                    {mine && prompt && key.prompt && key.state !== "off" && <PromptLimitButton routerId={key.id} keyName={key.name} prompt={key.prompt} general={prompt} />}
                      {mine && limits && key.parts && key.state !== "off" && <KeyLimitsButton routerId={key.id} keyName={key.name} parts={key.parts} general={limits} />}
                    {mine && canStop && <StopKey routerId={key.id} keyName={key.name} state={key.state} who={who?.name ?? null} />}
                  </TableCell>
                </TableRow>
                <Parts of={key} columns={4} />
              </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function Keys({ keys, people, all, now, canStop, nobodys, prompt, limits }: { keys: CodeSpend[]; people: KeyHolder[]; all: boolean; now: Date; canStop: boolean; nobodys: boolean; prompt: TokenLimit | null; limits: RouterLimit[] | null }) {
  // What's left of a key that doesn't work can't be used, but what it used counts.
  const everyone = monthQuota({ used: keys.reduce((all, { used }) => all + used, 0), limit: keys.reduce((all, key) => all + (works(key, now) ? key.limit : key.used), 0) }, now);
  const rows = keys.map((key) => ({ key, quota: monthQuota(key, now), who: holderOf(people, key.id) })).sort((a, b) => stoppedLast(a.key, b.key, now) || share(b.key) - share(a.key) || b.key.used - a.key.used);
  return (
    <>
      <div className="max-w-xl">
        <QuotaGraph name={all ? "Everyone together" : "These keys together"} quota={everyone} amount={dollars} moment={dayInUtc} again={`on ${dayInUtc(everyone.end)}`} />
      </div>
      <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label="Claude Code keys" tabIndex={0}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Who</TableHead>
              <TableHead scope="col">Last day</TableHead>
              <TableHead scope="col" className="text-right">Used</TableHead>
              <TableHead scope="col" className="text-right">Left</TableHead>
              <TableHead scope="col" className="text-right">At this pace</TableHead>
              <TableHead scope="col"><span className="sr-only">Change</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ key, quota, who }) => {
              const on = works(key, now);
              const warning = on ? paceInWords(quota) : null;
              // Claude Code is in the row itself.
              const others = key.parts?.filter(({ name }) => name !== "code") ?? [];
              return (
                <Fragment key={key.id}>
                  <TableRow className={others.length > 0 ? "border-0" : undefined}>
                    <TableHead scope="row" className="h-auto min-w-48 py-2 whitespace-normal text-foreground">
                      {who ? who.name : "Not linked to anyone"}
                      <span aria-hidden="true" className="my-1 block h-2 overflow-hidden rounded-sm bg-muted">
                        <span className="block h-full rounded-r-sm bg-chart-1" style={{ width: `${share(key) * 100}%` }} />
                      </span>
                      <span className="block text-sm font-normal text-muted-foreground">Key {key.name} {stopped(key, now)}<OwnLimits of={key} general={limits} /></span>
                      {warning && (
                        <span className="flex items-center gap-1.5 text-sm font-medium">
                          <TriangleAlert aria-hidden="true" className="size-4 shrink-0" /> {warning}
                        </span>
                      )}
                    </TableHead>
                    <TableCell className="whitespace-nowrap">{lastDay(key.expires)}</TableCell>
                    <TableCell className="text-right tabular-nums"><strong className="font-medium">{dollars(key.used)}</strong> of {dollars(key.limit)}</TableCell>
                    <TableCell className="text-right tabular-nums">{dollars(Math.max(key.limit - key.used, 0))}</TableCell>
                    <TableCell className="text-right tabular-nums">{dollars(!on || quota.warning === "out" ? quota.used : quota.projected)}</TableCell>
                    <TableCell className="space-x-2 text-right whitespace-nowrap">
                      {(who?.mine ?? nobodys) && <ChooseWho routerId={key.id} keyName={key.name} kind="CODE" who={who} people={people.filter(({ mine }) => mine)} />}
                      {(who?.mine ?? nobodys) && prompt && key.prompt && key.state !== "off" && <PromptLimitButton routerId={key.id} keyName={key.name} prompt={key.prompt} general={prompt} />}
                      {(who?.mine ?? nobodys) && limits && key.parts && key.state !== "off" && <KeyLimitsButton routerId={key.id} keyName={key.name} parts={key.parts} general={limits} />}
                      {(who?.mine ?? nobodys) && canStop && <StopKey routerId={key.id} keyName={key.name} state={key.state} who={who?.name ?? null} />}
                    </TableCell>
                  </TableRow>
                  {others.length > 0 && <Parts of={{ ...key, parts: others }} columns={6} />}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
