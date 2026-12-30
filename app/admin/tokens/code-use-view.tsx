import { TriangleAlert } from "lucide-react";
import { Fragment } from "react";

import { ChangeMenu } from "@/components/ctp/change-menu";
import { HelpIcon } from "@/components/ctp/help-icon";
import { claudeNote, KeyUse } from "@/components/ctp/key-limits";
import { ListTable, ListTableBody, ListTableCell, ListTableHead, ListTableHeader, ListTableRow, ListTableRowHead } from "@/components/ctp/list-table";
import { QuotaGraph } from "@/components/ctp/quota-graph";
import { badgeVariants } from "@/components/ui/badge";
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

/** What every coding key spent this month, the ones nearest to their budget first. */
export function CodeUseView({ use, people, all = true, called = "the keys you manage", now, canCreate = false, canStop = false, nobodys = true, prompt = null, limits = null, checks = false, mixes = false, room = {} }: { /** One key can be for coding and other models. */ mixes?: boolean; use: CodeUse; /** And teams. */ people: KeyHolder[]; /** Whether `use` has every key, and not only the ones the reader manages. */ all?: boolean; /** What the reader's keys are called when it isn't every key. */ called?: string; now: Date; /** The platform can make keys in the router. */ canCreate?: boolean; /** It can pause them too. */ canStop?: boolean; /** They may handle the keys that are nobody's. */ nobodys?: boolean; /** The prompt limit for every key, when the platform can change it for one. */ prompt?: TokenLimit | null; /** The limits for every key, when the platform can give one key its own. */ limits?: RouterLimit[] | null; /** The router can say if a new key fits. */ checks?: boolean; /** What a new key of each kind can still take, in words. */ room?: Partial<Record<KeyKind, string>> }) {
  return (
    <section aria-labelledby="code-use" className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="code-use" className="font-heading text-xl font-semibold">Coding this month</h2>
          <p className="text-muted-foreground">
            {use.state === "off"
              ? "These numbers aren't set up yet. They need the address and a token of the classroom router."
              : use.state === "unavailable"
                ? "The classroom router didn't answer, so these numbers aren't available. Try again in a minute."
                : use.keys.length === 0
                  ? all ? "The classroom router has no keys for coding yet." : `None of ${called} is for coding.`
                  : "In dollars, for each key. It can be a minute behind."}
          </p>
        </div>
        {canCreate && <div className="flex items-center gap-1"><CreateKey people={people.filter((person) => person.as !== null && person.mine)} now={now} checks={checks} mixes={mixes} room={room} /><HelpIcon about="keys that staff make" /></div>}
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

/** A row of its own under a key, with what it used of each part. A key for coding alone has that in its own row. */
function Parts({ of: { name, parts }, columns }: { of: ModelKey; columns: number }) {
  return (
    <ListTableRow className="hover:bg-transparent max-sm:min-h-0 max-sm:pt-0">
      <ListTableCell place="block" colSpan={columns} className="pt-0 pb-4 whitespace-normal">
        <div className="grid gap-3">
          {!parts && <p className="text-sm text-muted-foreground">The classroom router didn&apos;t say what this key used, or its limits.</p>}
          {parts && <KeyUse parts={parts} whose={`key ${name}`} />}
        </div>
      </ListTableCell>
    </ListTableRow>
  );
}

/** Everything that can change about a key. One that's off for good can only get another owner. */
function ChangeKey({ of: key, who, kind, people, shared, canStop, prompt, limits, site }: { of: ModelKey; who: KeyHolder | null; kind: KeyKind; people: KeyHolder[]; shared: boolean; canStop: boolean; prompt: TokenLimit | null; limits: RouterLimit[] | null; /** Who uses it, when that isn't the name of the owner. */ site?: string }) {
  const [on, about] = [key.state !== "off", { routerId: key.id, keyName: key.name }];
  return (
    <ChangeMenu
      name={`key ${key.name}`}
      items={[
        { text: "Who has it", window: <ChooseWho {...about} kind={kind} can={key.can} who={who} people={people.filter(({ mine }) => mine)} /> },
        on && prompt && key.prompt ? { text: "Prompt limit", window: <PromptLimitButton {...about} shared={shared} prompt={key.prompt} general={prompt} /> } : null,
        on && limits && key.parts ? { text: "Limits", window: <KeyLimitsButton {...about} shared={shared} parts={key.parts} general={limits} /> } : null,
        on && canStop && { text: key.state === "paused" ? "Resume" : "Stop", risky: key.state !== "paused", window: <StopKey {...about} state={key.state} who={site ?? who?.name ?? null} /> },
      ]}
    />
  );
}

/** The keys for the other models. They have a limit for each part, and no total. */
function ModelKeys({ keys, all, people, now, canStop, nobodys, prompt, limits }: { keys: ModelKey[]; /** Also the ones for coding. */ all: ModelKey[]; people: KeyHolder[]; now: Date; canStop: boolean; nobodys: boolean; prompt: TokenLimit | null; limits: RouterLimit[] | null }) {
  const rows = keys.map((key) => ({ key, who: holderOf(people, key.id) })).sort((a, b) => stoppedLast(a.key, b.key, now) || (a.who?.name ?? "").localeCompare(b.who?.name ?? "") || a.key.name.localeCompare(b.key.name));
  const shared = (key: ModelKey) => isShared(key, all);
  const note = claudeNote(keys.flatMap(({ parts }) => parts ?? []));
  return (
    <div className="mt-4 grid min-w-0 gap-3">
      <div>
        <h3 id="model-keys" className="font-heading text-base font-semibold">Keys for the models</h3>
        <p className="text-sm text-muted-foreground">They don&apos;t work for coding, and each part has its own limit. Each key shows what it used so far{note ? ". " : "."}{note}</p>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label="Keys for the models" tabIndex={0}>
        <ListTable>
          <ListTableHeader>
            <ListTableRow>
              <ListTableHead>Who</ListTableHead>
              <ListTableHead>Key</ListTableHead>
              <ListTableHead>Last day</ListTableHead>
              <ListTableHead><span className="sr-only">Change</span></ListTableHead>
            </ListTableRow>
          </ListTableHeader>
          <ListTableBody>
            {rows.map(({ key, who }) => {
              const environment = who?.environments?.[key.id];
              const mine = who?.mine ?? nobodys;
              return (
              <Fragment key={key.id}>
                <ListTableRow className="border-0">
                  <ListTableRowHead place="block" className="min-w-40">
                    {who ? who.name : "Not linked to anyone"}
                    {who && isTeam(who) && <span className="mt-1 block text-sm font-normal text-muted-foreground">Team, {who.handle}</span>}
                  </ListTableRowHead>
                  <ListTableCell place="block">
                    {key.name} <span className="text-muted-foreground">{stopped(key, now)}</span>
                    {environment && <span className="mt-1 block"><span className={badgeVariants({ variant: "outline" })}>{ENVIRONMENT_LABELS[environment]}</span></span>}
                    <KeyWords of={key} who={who} shared={shared(key)} now={now} />
                    <OwnLimits of={key} general={limits} />
                  </ListTableCell>
                  <ListTableCell place="line" label={key.expires ? "Last day" : undefined} className="whitespace-nowrap">{lastDay(key.expires)}</ListTableCell>
                  <ListTableCell place="end" className="text-right">
                    {mine && <ChangeKey of={key} who={who} kind="MODELS" people={people} shared={shared(key)} canStop={canStop} prompt={prompt} limits={limits} site={environment && who ? `The ${ENVIRONMENT_LABELS[environment].toLowerCase()} site of the team ${who.name}` : undefined} />}
                  </ListTableCell>
                </ListTableRow>
                <Parts of={key} columns={4} />
              </Fragment>
              );
            })}
          </ListTableBody>
        </ListTable>
      </div>
    </div>
  );
}

function Keys({ keys, others: models, people, all, now, canStop, nobodys, prompt, limits }: { keys: CodeSpend[]; /** The ones that aren't for coding. */ others: ModelKey[]; people: KeyHolder[]; all: boolean; now: Date; canStop: boolean; nobodys: boolean; prompt: TokenLimit | null; limits: RouterLimit[] | null }) {
  // What's left of a key that doesn't work can't be used, but what it used counts.
  const counted = perLimits(keys, now);
  const everyone = monthQuota({ used: counted.reduce((all, { used }) => all + used, 0), limit: counted.reduce((all, key) => all + (works(key, now) ? key.limit : key.used), 0) }, now);
  const rows = keys.map((key) => ({ key, quota: monthQuota(key, now), who: holderOf(people, key.id) })).sort((a, b) => stoppedLast(a.key, b.key, now) || share(b.key) - share(a.key) || b.key.used - a.key.used);
  return (
    <>
      <div className="max-w-xl">
        <QuotaGraph name={all ? "Everyone together" : "These keys together"} quota={everyone} amount={dollars} moment={dayInUtc} again={`on ${dayInUtc(everyone.end)}`} />
      </div>
      <div className="overflow-x-auto rounded-lg border border-border" role="region" aria-label="Coding keys" tabIndex={0}>
        <ListTable>
          <ListTableHeader>
            <ListTableRow>
              <ListTableHead>Who</ListTableHead>
              <ListTableHead>Last day</ListTableHead>
              <ListTableHead className="text-right">Used</ListTableHead>
              <ListTableHead className="text-right">Left</ListTableHead>
              <ListTableHead className="text-right">At this pace</ListTableHead>
              <ListTableHead><span className="sr-only">Change</span></ListTableHead>
            </ListTableRow>
          </ListTableHeader>
          <ListTableBody>
            {rows.map(({ key, quota, who }) => {
              const on = works(key, now);
              const warning = on ? paceInWords(quota) : null;
              // Coding is in the row itself.
              const others = key.parts?.filter(({ name }) => name !== "code") ?? [];
              return (
                <Fragment key={key.id}>
                  <ListTableRow className={others.length > 0 ? "border-0" : undefined}>
                    <ListTableRowHead place="block" className="min-w-48">
                      {who ? who.name : "Not linked to anyone"}
                      <span aria-hidden="true" className="my-1 block h-2 overflow-hidden rounded-sm bg-muted max-sm:mt-3">
                        <span className="block h-full rounded-r-sm bg-chart-1" style={{ width: `${share(key) * 100}%` }} />
                      </span>
                      <span className="block text-sm font-normal text-muted-foreground">Key {key.name} {stopped(key, now)}<KeyWords of={key} who={who} shared={isShared(key, [...keys, ...models])} now={now} /><OwnLimits of={key} general={limits} /></span>
                      {warning && (
                        <span className="flex items-center gap-1.5 text-sm font-medium">
                          <TriangleAlert aria-hidden="true" className="size-4 shrink-0" /> {warning}
                        </span>
                      )}
                    </ListTableRowHead>
                    <ListTableCell place="line" label={key.expires ? "Last day" : undefined} className="whitespace-nowrap">{lastDay(key.expires)}</ListTableCell>
                    <ListTableCell place="more" label="Used" className="text-right tabular-nums"><strong className="font-medium">{dollars(key.used)}</strong> of {dollars(key.limit)}</ListTableCell>
                    <ListTableCell place="more" label="Left" className="text-right tabular-nums">{dollars(Math.max(key.limit - key.used, 0))}</ListTableCell>
                    <ListTableCell place="more" label="At this pace" className="text-right tabular-nums">{dollars(!on || quota.warning === "out" ? quota.used : quota.projected)}</ListTableCell>
                    <ListTableCell place="end" className="text-right">
                      {(who?.mine ?? nobodys) && <ChangeKey of={key} who={who} kind="CODE" people={people} shared={isShared(key, [...keys, ...models])} canStop={canStop} prompt={prompt} limits={limits} />}
                    </ListTableCell>
                  </ListTableRow>
                  {others.length > 0 && <Parts of={{ ...key, parts: others }} columns={6} />}
                </Fragment>
              );
            })}
          </ListTableBody>
        </ListTable>
      </div>
    </>
  );
}
