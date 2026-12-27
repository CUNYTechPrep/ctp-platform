import { TriangleAlert } from "lucide-react";
import { Fragment } from "react";

import { claudeNote, KeyUse } from "@/components/ctp/key-limits";
import { QuotaGraph } from "@/components/ctp/quota-graph";
import { badgeVariants } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dayInUtc, dollars, isShared, monthQuota, perLimits, type CodeSpend, type CodeUse, type ModelKey } from "@/lib/ai/code-use";
import { lastDay, stopped, works } from "@/lib/ai/key-dates";
import { ownLimits, type RouterLimit, type TokenLimit } from "@/lib/ai/limit-names";
import { paceInWords } from "@/lib/ai/near-limit";
import { ENVIRONMENT_LABELS, isTeam, type KeyHolder } from "@/lib/ai/key-owner";
import { beyond, modelsInWords } from "@/lib/ai/models";
import type { KeyKind } from "@/lib/ai/router-keys";

import { ChooseWho } from "./choose-who";
import { CreateKey } from "./create-key";
import { KeyLimitsButton } from "./key-limits-button";
import { PromptLimitButton } from "./prompt-limit";
import { StopKey } from "./stop-key";

/** What every Claude Code key spent this month, the ones nearest to their budget first. */
export function CodeUseView({ use, people, all = true, called = "the keys you manage", now, canCreate = false, canStop = false, nobodys = true, prompt = null, limits = null, checks = false, mixes = false, room = {} }: { /** One key can be for Claude Code and other models. */ mixes?: boolean; use: CodeUse; /** And teams. */ people: KeyHolder[]; /** Whether `use` has every key, and not only the ones the reader manages. */ all?: boolean; /** What the reader's keys are called when it isn't every key. */ called?: string; now: Date; /** The platform can make keys in the router. */ canCreate?: boolean; /** It can pause them too. */ canStop?: boolean; /** They may handle the keys that are nobody's. */ nobodys?: boolean; /** The prompt limit for every key, when the platform can change it for one. */ prompt?: TokenLimit | null; /** The limits for every key, when the platform can give one key its own. */ limits?: RouterLimit[] | null; /** The router can say if a new key fits. */ checks?: boolean; /** What a new key of each kind can still take, in words. */ room?: Partial<Record<KeyKind, string>> }) {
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
        {canCreate && <CreateKey people={people.filter((person) => person.as !== null && person.mine)} now={now} checks={checks} mixes={mixes} room={room} />}
      </div>
      {use.state === "ok" && use.keys.length > 0 && <Keys keys={use.keys} others={use.models} people={people} all={all} now={now} canStop={canStop} nobodys={nobodys} prompt={prompt} limits={limits} />}
      {use.state === "ok" && use.models.length > 0 && <ModelKeys keys={use.models} all={[...use.keys, ...use.models]} people={people} now={now} canStop={canStop} nobodys={nobodys} prompt={prompt} limits={limits} />}
    </section>
  );
}

/** How much of its budget a key used. A budget of 0 has nothing left. */
const share = ({ used, limit }: CodeSpend) => (limit > 0 ? Math.min(used / limit, 1) : 1);

const holderOf = (people: KeyHolder[], routerId: string) => people.find(({ keys }) => keys.includes(routerId)) ?? null;

/** Keys that don't work anymore stay in the tables, under the ones that do. */
const stoppedLast = (a: ModelKey, b: ModelKey, now: Date) => Number(works(b, now)) - Number(works(a, now));

/** The key as its owner knows it, and that it shares its limits. The numbers of such a key are for all of them. */
function KeyWords({ of: key, who, shared, now }: { now: Date; of: ModelKey; who: KeyHolder | null; shared: boolean }) {
  const name = who?.names?.[key.id];
  const more = who?.may && works(key, now) ? beyond(key.can, who.may) : [];
  return (
    <>
      {name && <span className="block break-words">{name}</span>}
      {key.can && <span className="block text-sm font-normal whitespace-normal text-muted-foreground">{key.can.length > 0 ? `For ${modelsInWords(key.can)}` : "For nothing anymore"}</span>}
      {more.length > 0 && <span className="block text-sm font-normal whitespace-normal text-foreground">Also works for something {who!.name} may not use now: {modelsInWords(more)}. Take it away on {isTeam(who!) ? "the page with the teams" : "People"} to take it off the key.</span>}
      {shared && <span className="block text-sm font-normal whitespace-normal text-muted-foreground">Shares its limits with their other keys, so this is what they used together.</span>}
    </>
  );
}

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
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={columns} className="pt-0 pb-4 whitespace-normal">
        {/* On a phone the table is wider than the screen, and a bar that's cut off looks full. */}
        <div className="grid gap-3 max-sm:max-w-[calc(100vw-7rem)]">
          {!parts && <p className="text-sm text-muted-foreground">The classroom router didn&apos;t say what this key used, or its limits.</p>}
          {parts && <KeyUse parts={parts} whose={`key ${name}`} />}
        </div>
      </TableCell>
    </TableRow>
  );
}

/** The keys for the other models. They have a limit for each part, and no total. */
function ModelKeys({ keys, all, people, now, canStop, nobodys, prompt, limits }: { keys: ModelKey[]; /** Also the ones for Claude Code. */ all: ModelKey[]; people: KeyHolder[]; now: Date; canStop: boolean; nobodys: boolean; prompt: TokenLimit | null; limits: RouterLimit[] | null }) {
  const rows = keys.map((key) => ({ key, who: holderOf(people, key.id) })).sort((a, b) => stoppedLast(a.key, b.key, now) || (a.who?.name ?? "").localeCompare(b.who?.name ?? "") || a.key.name.localeCompare(b.key.name));
  const shared = (key: ModelKey) => isShared(key, all);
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
              const environment = who?.environments?.[key.id];
              const mine = who?.mine ?? nobodys;
              return (
              <Fragment key={key.id}>
                <TableRow className="border-0">
                  <TableHead scope="row" className="h-auto min-w-40 py-2 whitespace-normal text-foreground">
                    {who ? who.name : "Not linked to anyone"}
                    {who && isTeam(who) && <span className="mt-1 block text-sm font-normal text-muted-foreground">Team, {who.handle}</span>}
                  </TableHead>
                  <TableCell>
                    {key.name} <span className="text-muted-foreground">{stopped(key, now)}</span>
                    {environment && <span className="mt-1 block"><span className={badgeVariants({ variant: "outline" })}>{ENVIRONMENT_LABELS[environment]}</span></span>}
                    <KeyWords of={key} who={who} shared={shared(key)} now={now} />
                    <OwnLimits of={key} general={limits} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{lastDay(key.expires)}</TableCell>
                  <TableCell className="space-x-2 text-right whitespace-nowrap">
                    {mine && <ChooseWho routerId={key.id} keyName={key.name} kind="MODELS" can={key.can} who={who} people={people.filter(({ mine }) => mine)}/>}
                    {mine && prompt && key.prompt && key.state !== "off" && <PromptLimitButton shared={shared(key)} routerId={key.id} keyName={key.name} prompt={key.prompt} general={prompt} />}
                      {mine && limits && key.parts && key.state !== "off" && <KeyLimitsButton shared={shared(key)} routerId={key.id} keyName={key.name} parts={key.parts} general={limits} />}
                    {mine && canStop && <StopKey routerId={key.id} keyName={key.name} state={key.state} who={who && (environment ? `The ${ENVIRONMENT_LABELS[environment].toLowerCase()} site of the team ${who.name}` : who.name)} />}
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

function Keys({ keys, others: models, people, all, now, canStop, nobodys, prompt, limits }: { keys: CodeSpend[]; /** The ones that aren't for Claude Code. */ others: ModelKey[]; people: KeyHolder[]; all: boolean; now: Date; canStop: boolean; nobodys: boolean; prompt: TokenLimit | null; limits: RouterLimit[] | null }) {
  // What's left of a key that doesn't work can't be used, but what it used counts.
  const counted = perLimits(keys, now);
  const everyone = monthQuota({ used: counted.reduce((all, { used }) => all + used, 0), limit: counted.reduce((all, key) => all + (works(key, now) ? key.limit : key.used), 0) }, now);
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
                      <span className="block text-sm font-normal text-muted-foreground">Key {key.name} {stopped(key, now)}<KeyWords of={key} who={who} shared={isShared(key, [...keys, ...models])} now={now} /><OwnLimits of={key} general={limits} /></span>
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
                      {(who?.mine ?? nobodys) && <ChooseWho routerId={key.id} keyName={key.name} kind="CODE" can={key.can} who={who} people={people.filter(({ mine }) => mine)} />}
                      {(who?.mine ?? nobodys) && prompt && key.prompt && key.state !== "off" && <PromptLimitButton shared={isShared(key, [...keys, ...models])} routerId={key.id} keyName={key.name} prompt={key.prompt} general={prompt} />}
                      {(who?.mine ?? nobodys) && limits && key.parts && key.state !== "off" && <KeyLimitsButton shared={isShared(key, [...keys, ...models])} routerId={key.id} keyName={key.name} parts={key.parts} general={limits} />}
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
