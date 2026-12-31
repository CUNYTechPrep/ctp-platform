import Link from "next/link";
import type { ReactNode } from "react";

import { claudeNote, KeyUse } from "@/components/ctp/key-limits";
import { badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LIMIT_NAMES, limitAmount, warningOf, type KeyPart } from "@/lib/ai/limit-names";
import { MAY_READ, OWNER_IN_WORDS } from "@/lib/ai/backends";
import { ENVIRONMENT_LABELS } from "@/lib/ai/key-owner";
import { modelsInWords } from "@/lib/ai/models";
import type { FellowBackend } from "@/lib/ai/brought-keys";
import type { OwnKey, OwnKeys } from "@/lib/ai/own-keys";

import { TurnOff } from "./turn-off";

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const count = (value: number) => Math.round(value).toLocaleString("en-US");

function useInWords({ use }: OwnKey): string {
  if (use === null) return "What it did isn't available right now.";
  if (use.lastDay === null) return "Not used in the last 30 days.";
  return `Last used ${DAY.format(new Date(`${use.lastDay}T00:00:00Z`))}. In the last 30 days: ${count(use.requests)} ${use.requests === 1 ? "request" : "requests"}, ${count(use.tokens)} tokens.`;
}

function KeyRow({ item, team, sayOwner = false }: { item: OwnKey; team: string | null; /** Another key has the same name, so the note above the keys doesn't say which one it means. */ sayOwner?: boolean }) {
  const { id, name, models, kind, environment, stopped, lastDay, canTurnOff, owner } = item;
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 p-4">
      <div className="grid min-w-0 gap-1">
        <p className="flex flex-wrap items-center gap-2 font-medium break-words">
          {name}
          <span className={badgeVariants({ variant: "outline" })}>{environment ? ENVIRONMENT_LABELS[environment] : kind === "CODE" ? "Coding" : "Models"}</span>
          {stopped && <span className="font-normal text-muted-foreground">{stopped}</span>}
        </p>
        {models && works(item) && <p className="text-sm">{models.length > 0 ? `Works for ${modelsInWords(models)}.` : `It doesn't work for anything anymore. ${canTurnOff ? "You can turn it off." : "Ask staff if you need it."}`}</p>}
        {sayOwner && owner && <p className="text-sm">{OWNER_IN_WORDS[owner]} owns the model backend it uses.</p>}
        <p className="text-sm text-muted-foreground">{useInWords(item)}{!stopped && lastDay && lastDay !== "No last day" && ` It works until ${lastDay}.`}</p>
      </div>
      {canTurnOff && <TurnOff id={id} name={name} team={team} />}
    </li>
  );
}

/** Who else may read what goes through these keys, said once. Only some of them? Then it names those. */
function WhoMayRead({ keys }: { keys: OwnKey[] }) {
  const owners = [...new Set(keys.flatMap(({ owner }) => owner ?? []))];
  return owners.map((owner) => {
    const theirs = keys.filter((key) => key.owner === owner);
    const uses = theirs.length < keys.length ? `${new Intl.ListFormat("en").format(theirs.map(({ name }) => name))} ${theirs.length === 1 ? "uses" : "use"}` : keys.length === 1 ? "this key uses" : "these keys use";
    return (
      <p key={owner} className="max-w-prose text-sm break-words">
        {OWNER_IN_WORDS[owner]} owns the model backend {uses}. {owner === "PARTNER" && "They see how much everyone on it uses together. "}This platform doesn&apos;t show them what you write, {MAY_READ}{" "}
        <Link href="/docs/token-use#when-someone-else-owns-the-backend" className="text-link underline underline-offset-4">What they can see</Link>
      </p>
    );
  });
}

/** The first thing to know about a set of limits: coding when it's there, or else what was used the most. */
function mainOf(parts: KeyPart[]): KeyPart {
  const share = ({ used, limit }: KeyPart) => (limit ? used / limit : 0);
  return parts.find(({ name }) => name === "code") ?? [...parts].sort((a, b) => share(b) - share(a))[0]!;
}

/** What's used in one line, with anything that's close to its limit. The rest of the limits are in the part about AI help. */
function LimitLine({ names, parts, of, link }: { /** When there's more than one set of limits. */ names: string[] | null; parts: KeyPart[]; /** The team, for the link. */ of: string | null; link: boolean }) {
  const main = mainOf(parts);
  const close = parts.filter((part) => part !== main && warningOf(part));
  return (
    <p className="max-w-prose text-sm break-words">
      {names && `${new Intl.ListFormat("en").format(names)}: `}
      {main.name !== "code" && `${LIMIT_NAMES[main.name]}, `}
      <strong className="font-medium tabular-nums">{limitAmount(main.used, main.unit)}</strong> {main.limit === null ? "" : `of ${limitAmount(main.limit, main.unit)} `}used this {main.period}.{" "}
      {warningOf(main) && `${warningOf(main)}. `}
      {close.map((part) => `${LIMIT_NAMES[part.name]}: ${warningOf(part)!.toLowerCase()}. `)}
      {link && (
        <Link href={of ? "#team-limits" : "#ai-help"} className="text-link underline underline-offset-4">
          {of ? "See the team's limits" : "See your limits"}
          {of && <span className="sr-only"> for {of}</span>}
        </Link>
      )}
    </p>
  );
}

const works = ({ stopped }: OwnKey) => stopped === null || stopped === "is paused";

function Keys({ title, about, note: who, of: { team, may, keys, limits, whyNot }, id, limitsElsewhere }: { title: string; about: string; /** Who sees them. */ note?: ReactNode; of: OwnKeys; id: string; limitsElsewhere: boolean }) {
  const [there, gone] = [keys.filter(works), keys.filter((key) => !works(key))];
  // Someone without the part about AI help has them all here.
  const here = limitsElsewhere ? [] : limits;
  const note = claudeNote(here.flatMap(({ parts }) => parts));
  return (
    <section aria-labelledby={id} className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id={id} className="scroll-mt-20 font-heading text-xl font-semibold">{title}</h2>
          {who && <div className="mt-1 mb-3">{who}</div>}
          <p className="max-w-prose text-sm text-muted-foreground">{about}</p>
          {may.length > 0 && <p className="max-w-prose text-sm">{team ? "The team" : "You"} can make a key for {modelsInWords(may)}. Staff can change that.</p>}
        </div>
        {!whyNot && (
          <Button asChild>
            <Link href={team ? `/me/keys/new?team=${encodeURIComponent(team.id)}` : "/me/keys/new"}>New key{team && <span className="sr-only"> for {team.name}</span>}</Link>
          </Button>
        )}
      </div>
      {whyNot && <p className="text-sm">{whyNot}</p>}
      {limitsElsewhere && limits.map(({ names, parts }, index) => <LimitLine key={names.join()} names={limits.length > 1 ? names : null} parts={parts} of={team?.name ?? null} link={index === limits.length - 1} />)}
      <WhoMayRead keys={there} />
      {there.length > 0 ? (
        <ul aria-label={title} className="divide-y divide-border rounded-lg border border-border">
          {there.map((key) => <KeyRow key={key.id} item={key} team={team?.name ?? null} sayOwner={there.some((other) => other.id !== key.id && other.name === key.name && other.owner !== key.owner)} />)}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">No keys yet.</p>
      )}
      {here.map(({ names, parts }) => (
        <div key={names.join()} className="grid min-w-0 gap-3">
          <div>
            <h3 className="font-heading text-base font-semibold">{here.length > 1 ? `Limits of ${new Intl.ListFormat("en").format(names)}` : "Limits"}</h3>
            {names.length > 1 && <p className="text-sm text-muted-foreground">These keys share one set of limits, so this is what they used together.</p>}
          </div>
          <KeyUse parts={parts} whose={new Intl.ListFormat("en").format(names)} />
        </div>
      ))}
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
      {gone.length > 0 && (
        <details className="text-sm">
          <summary className="w-fit cursor-pointer rounded-sm text-muted-foreground">{gone.length === 1 ? "1 key that doesn't work anymore" : `${gone.length} keys that don't work anymore`}</summary>
          <ul aria-label={`${title} that don't work anymore`} className="mt-3 divide-y divide-border rounded-lg border border-border">
            {gone.map((key) => <KeyRow key={key.id} item={key} team={team?.name ?? null} />)}
          </ul>
        </details>
      )}
    </section>
  );
}

/** Someone who left staff can still have keys with limits of their own, and can't make more of those. */
function limitsInWords({ ownLimits, limits }: OwnKeys): string {
  if (ownLimits) return "A new one can share the limits of your first key, or have its own.";
  return limits.length > 1 ? "Some of yours have limits of their own. A new one shares the limits of your first key." : "All of them share one set of limits.";
}

/** Keys for the project of an EPL partner. They're apart from the others, because the partner owns what's behind them. */
function PartnerKeys({ keys, backends }: { keys: OwnKey[]; backends: FellowBackend[] }) {
  const [there, gone] = [keys.filter(works), keys.filter((key) => !works(key))];
  return (
    <section aria-labelledby="partner-keys" className="grid min-w-0 gap-4">
      <div>
        <h2 id="partner-keys" className="font-heading text-xl font-semibold">Keys for a partner&apos;s project</h2>
        <p className="max-w-prose text-sm text-muted-foreground">Only for your work on that project. Your own is turned off when you leave the team. A key for the team is for its hosted project, and is in the team&apos;s list. Use your other keys for everything else.</p>
      </div>
      {backends.length > 0 && (
        <ul aria-label="Partners' backends" className="divide-y divide-border rounded-lg border border-border">
          {backends.map(({ short, name, partner, teams, models, trouble, whyNot }) => (
            <li key={short} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 p-4">
              <div className="grid min-w-0 gap-1">
                <p className="font-medium break-words">{name}</p>
                <p className="text-sm text-muted-foreground">From {partner}, for {new Intl.ListFormat("en").format(teams.map(({ name }) => name))}. {models.length} {models.length === 1 ? "model" : "models"} to pick from.</p>
                {trouble && <p className="max-w-prose text-sm font-medium">{trouble}</p>}
                {whyNot && <p className="text-sm">{whyNot}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {!whyNot && <Button asChild size="sm"><Link href={`/me/keys/new?partner=${encodeURIComponent(short)}`}>New key<span className="sr-only"> for {name}</span></Link></Button>}
                {teams.map((team) => !team.whyNot && <Button key={team.id} asChild size="sm" variant="outline"><Link href={`/me/keys/new?partner=${encodeURIComponent(short)}&team=${encodeURIComponent(team.id)}`}>New key for {team.name}<span className="sr-only"> on {name}</span></Link></Button>)}
              </div>
            </li>
          ))}
        </ul>
      )}
      <WhoMayRead keys={there} />
      {there.length > 0 && <ul aria-label="Your keys for a partner's project" className="divide-y divide-border rounded-lg border border-border">{there.map((key) => <KeyRow key={key.id} item={key} team={null} />)}</ul>}
      {gone.length > 0 && (
        <details className="text-sm">
          <summary className="w-fit cursor-pointer rounded-sm text-muted-foreground">{gone.length === 1 ? "1 key that doesn't work anymore" : `${gone.length} keys that don't work anymore`}</summary>
          <ul aria-label="Keys for a partner's project that don't work anymore" className="mt-3 divide-y divide-border rounded-lg border border-border">{gone.map((key) => <KeyRow key={key.id} item={key} team={null} />)}</ul>
        </details>
      )}
    </section>
  );
}

/** Someone's own keys, and the ones of each team they're on. A key itself is never here: it's shown once, when it's made. */
export function OwnKeysView({ own, teams, partners = [], backends = [], limitsElsewhere = false, note }: { /** They have the part about AI help, with all the limits. */ limitsElsewhere?: boolean; note?: ReactNode; own: OwnKeys; teams: OwnKeys[]; /** Their keys for the backends of partners. */ partners?: OwnKey[]; /** The ones they can make a key for. */ backends?: FellowBackend[] }) {
  return (
    <div className="grid min-w-0 gap-10">
      <Keys id="own-keys" title="Your keys" note={note} limitsElsewhere={limitsElsewhere} of={own} about={`For coding with an agent and for the other models, on your own computer. Make one for each place you use it, like your laptop. ${limitsInWords(own)}`} />
      {(partners.length > 0 || backends.length > 0) && <PartnerKeys keys={partners} backends={backends} />}
      {teams.map((keys) => keys.team && (
        <Keys key={keys.team.id} id={`team-${keys.team.id}`} title={`Keys of ${keys.team.name}`} limitsElsewhere={limitsElsewhere} of={keys} about={`${keys.team.cohort}. For your project's site, never for your own computer. Everyone on the team sees this list, and can make a key or turn one off.`} />
      ))}
      <p className="text-sm">
        <Link href="/docs/token-use#your-keys" className="text-link underline underline-offset-4">How keys work, and what to do when one gets out</Link>
      </p>
    </div>
  );
}
