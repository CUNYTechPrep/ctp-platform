import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { backendName, fitInWords, fitOf, mayAddKeys, mayChangeBackend, mayChangeOwner, maySeeBackend, ownerOf, ownerText, USE_NAMES, USE_ORDER, useInText, type Backend, type BackendActor, type Backends, type OwnerPerson, type OwnerRow } from "@/lib/ai/backends";
import { dayInUtc } from "@/lib/ai/code-use";
import { limitAmount } from "@/lib/ai/limit-names";
import { keyText, type KeyRow } from "@/lib/ai/router-key-rows";

import { EditBackend } from "./edit-backend";
import { StaffFailover } from "./staff-failover";
import { GiveKey, TakeKeyOff } from "./key-account";
import { ChangeOwner, TurnOff } from "./owner";
import { EditUses } from "./edit-uses";

type Props = { keys: KeyRow[]; /** Who owns the ones that aren't CTP's. */ owners: OwnerRow[]; /** Everyone who can own one. */ people: OwnerPerson[]; /** Who's looking. */ actor: BackendActor; /** The router's id of the platform's own key, when staff picked it. */ platformKey: string | null };

const WHY = {
  off: "The backends aren't set up here yet. They need a token of the classroom router, and a router that has them. Everything else works as before.",
  unavailable: "The classroom router didn't answer, so the backends aren't available. Their limits still hold. Try again in a minute.",
};

/** Where the money for the models goes: each account, whose it is, how much it has, and what uses it. An owner who isn't an Admin sees only their own. */
export function BackendsView({ backends: use, ...rest }: Props & { backends: Backends }) {
  return (
    <div className="flex flex-col gap-8">
      {use.state === "ok" ? <Accounts {...rest} backends={use.backends} uses={use.uses} /> : <p id="accounts" className="max-w-prose text-muted-foreground">{WHY[use.state]}</p>}
    </div>
  );
}

/** The account that a key has of its own, or null. */
const accountOf = (backends: Backend[], key: string | null) => (key && backends.find(({ account }) => account?.keys.includes(key))) || null;

function Accounts({ backends, uses, keys, platformKey, ...rest }: Props & { backends: Backend[]; uses: Extract<Backends, { state: "ok" }>["uses"] }) {
  const named = (id: string) => backendName(backends.find((backend) => backend.id === id) ?? { id });
  const own = accountOf(backends, platformKey);
  const platform = keys.find(({ id }) => id === platformKey);
  const { owners, actor } = rest;
  const shown = backends.filter((backend) => maySeeBackend(actor, ownerOf(backend, owners)));
  const several = shown.filter((backend) => ownerOf(backend, owners).kind === "SEVERAL").map(backendName);
  return (
    <>
      {actor.admin && (<section aria-labelledby="account-uses" className="grid min-w-0 gap-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 id="account-uses" className="font-heading text-xl font-semibold">What uses which backend</h2>
            <p className="max-w-prose text-muted-foreground">These are for every key that has no backend of its own.</p>
          </div>
          <EditUses accounts={backends.filter(({ account, ready }) => account && !account.partner && ready)} uses={uses} keys={keys} platformKey={platformKey} platformAccount={own?.id ?? null} />
        </div>
        <dl className="divide-y divide-border rounded-lg border border-border text-sm">
          {USE_ORDER.map((name) => (
            <UseRow key={name} name={USE_NAMES[name]}>{named(uses[name])}</UseRow>
          ))}
          <UseRow name="The platform's own key">
            {platformKey === null ? <span className="text-muted-foreground">Nobody said which key it is, so it goes with the fellows&apos; app keys.</span> : <>{own ? named(own.id) : `${named(uses.claude)}, with the fellows' app keys`} <span className="text-muted-foreground">(key {platform?.name ?? platformKey})</span></>}
          </UseRow>
        </dl>
      </section>)}
      <section aria-labelledby="accounts" className="grid min-w-0 gap-4">
        <div>
          <h2 id="accounts" className="scroll-mt-20 font-heading text-xl font-semibold">Backends</h2>
          <p className="max-w-prose text-muted-foreground">Months are in UTC. The use is what the classroom router counted, so a bill can be a little different.</p>
        </div>
        {several.length > 0 && (
          <p className="flex max-w-prose items-start gap-2 text-sm font-medium">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>A backend has one owner now, and {new Intl.ListFormat("en", { type: "conjunction" }).format(several)} {several.length === 1 ? "has" : "have"} more. Nobody was removed. Pick one with Change owner.</span>
          </p>
        )}
        {shown.length === 0 && <p className="text-muted-foreground">You don&apos;t own a backend right now.</p>}
        <ul className="grid min-w-0 gap-4">
          {shown.map((backend) => (
            <AccountCard key={backend.id} {...rest} backend={backend} backends={backends} keys={keys} platformKey={platformKey} />
          ))}
        </ul>
      </section>
    </>
  );
}

const UseRow = ({ name, children }: { name: string; children: ReactNode }) => (
  <div className="grid gap-x-6 gap-y-1 p-3 sm:grid-cols-[14rem_minmax(0,1fr)]">
    <dt className="font-medium">{name}</dt>
    <dd>{children}</dd>
  </div>
);

const Fact = ({ name, children, more }: { name: string; children: ReactNode; more?: ReactNode }) => (
  <div className="min-w-0">
    <dt className="text-sm text-muted-foreground">{name}</dt>
    <dd className="font-medium tabular-nums">{children}</dd>
    {more && <dd className="text-sm text-muted-foreground">{more}</dd>}
  </div>
);

function AccountCard({ backend, backends, keys, owners, people, actor, platformKey }: Props & { backend: Backend; backends: Backend[] }) {
  const owned = ownerOf(backend, owners);
  const changes = mayChangeBackend(actor, owned);
  const partners = owned.kind === "PARTNER" || owned.kind === "SEVERAL";
  const off = owned.kind === "NONE" && backend.limit === 0;
  const { id, unit, ready, uses, limit, ownerLimit, holds, used, runsOut, account, keysTotal, withFailover, warn } = backend;
  const name = backendName(backend);
  const heading = `account-${id.replace(":", "-")}`;
  const amount = (value: number | null) => (value === null ? "None" : limitAmount(value, unit));
  const fit = fitOf(backend);
  const both = limit !== null && ownerLimit !== null;
  const held = (value: number | null) => (both && value === holds ? "This one holds" : undefined);
  // Keys that work and weren't given to a backend. They use the usual ones.
  const usual = keys.filter((key) => key.works && !accountOf(backends, key.id)).length;
  const ctps = backends.filter((other) => other.account && !other.account.partner && other.ready && other.id !== id);
  const failover = account?.failover ? backends.find((other) => other.id === account.failover) : null;
  return (
    <li aria-labelledby={heading} className="grid min-w-0 gap-4 rounded-lg border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id={heading} className="font-heading text-lg font-semibold break-words">{name}</h3>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              {ready ? <CircleCheck aria-hidden="true" className="size-4 shrink-0" /> : <CircleAlert aria-hidden="true" className="size-4 shrink-0" />}
              {ready ? "Its secret is set" : "Its secret isn't set, so nothing can use it"}
            </span>
            <span>In the router: {id}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {owned.kind === "NONE" && actor.admin && !off && <TurnOff backend={backend} />}
          {account && mayChangeOwner(actor, owned) && <ChangeOwner backend={backend} owned={owned} people={people} />}
          {changes && <EditBackend backend={backend} partner={partners} others={ctps} />}
          {actor.admin && account && (account.failoverAllowed || (owned.kind === "STAFF" && account.failoverAllowed !== null)) && <StaffFailover backend={backend} owned={owned} others={ctps} />}
        </div>
      </div>
      {owned.kind === "NONE" && (
        <p className="flex items-start gap-2 text-sm font-medium">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> {off ? "It needs an owner, and it's turned off." : "It needs an owner. The keys it has go on using it, and it gets no new ones until then."}
        </p>
      )}
      {fit && (
        <p className="flex items-start gap-2 text-sm font-medium">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> {fitInWords(fit)}
        </p>
      )}
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Fact name="Owner" more={owned.kind === "STAFF" && !changes ? "Admins can only add keys" : undefined}>{ownerText(owned)}</Fact>
        <Fact name="Used this month" more={runsOut ? (holds !== null && used >= holds ? "That's all of it" : `Runs out around ${dayInUtc(new Date(runsOut))} at this pace`) : undefined}>{limitAmount(used, unit)}</Fact>
        <Fact name={partners ? "CTP's limit a month" : "Limit a month"} more={held(limit)}>{amount(limit)}</Fact>
        {(partners || ownerLimit !== null) && <Fact name="The owner's limit a month" more={held(ownerLimit)}>{amount(ownerLimit)}</Fact>}
        <Fact name="What all keys could use" more={<>If every key used all of its limits.{holds !== null && ` Warns from ${warn}%.`}</>}>{keysTotal === null ? "No end" : `${limitAmount(keysTotal, unit)} a month`}</Fact>
        {account?.partner && (account.failoverAllowed || owned.kind === "STAFF") && (
          <Fact name="When it's full" more={account.failoverAllowed ? `CTP pays for that, up to ${amount(account.failoverMax)} a month. ${amount(account.failoverUsed ?? 0)} so far.` : account.failoverAllowed === null ? "Going on with CTP's isn't available yet" : "Only an Admin can let it go on with one of CTP's"}>
            {account.failoverAllowed ? `Goes on with ${failover ? backendName(failover) : "one of CTP's"}` : "It stops"}
          </Fact>
        )}
        {account && !account.partner && (
          <Fact name="When it's full" more={failover && (account.failoverMax !== null ? `Up to ${amount(account.failoverMax)} a month` : "Without a limit for that")}>
            {failover ? `Goes on with ${backendName(failover)}` : "It stops"}
          </Fact>
        )}
      </dl>
      {keysTotal !== null && backend.keysWithoutLimit > 0 && (
        <p className="max-w-prose text-sm text-muted-foreground">
          {backend.keysWithoutLimit === 1 ? "1 key has no Claude limit for a month, so its limit for an hour counts" : `${backend.keysWithoutLimit} keys have no Claude limit for a month, so their limit for an hour counts`} for every hour of the month. That makes the total high.
        </p>
      )}
      {withFailover !== null && withFailover !== holds && <p className="text-sm text-muted-foreground">With the failover it has {amount(withFailover)} a month.</p>}
      <p className="text-sm">{uses.length > 0 ? `It's the usual backend for ${new Intl.ListFormat("en", { type: "conjunction" }).format(USE_ORDER.filter((use) => uses.includes(use)).map(useInText))}.${usual > 0 ? ` ${usual === 1 ? "1 working key has no backend of its own, so it goes" : `${usual} working keys have no backend of their own, so they go`} by the usual ones.` : ""}` : account ? "Only the keys that were given to it use it." : `${id === "elevenlabs" ? "Speech uses" : "The models that aren't Claude use"} it.`}</p>
      {account && (
        <div className="border-t border-border pt-4">
          <People title={`Keys with this backend${account.keys.length > 0 ? ` (${account.keys.length})` : ""}`} none="No key was given to it." action={ready && mayAddKeys(actor, owned) && <GiveKey backend={id} name={name} keys={keys.filter((key) => key.works && !account.keys.includes(key.id) && !(account.partner && key.id === platformKey))} />}>
            {account.keys.map((key) => {
              const row = keys.find((one) => one.id === key);
              const text = row ? keyText(row) : `Key ${key}`;
              return (
                <Line key={key} action={(changes || (owned.kind === "NONE" && actor.admin)) && <TakeKeyOff routerId={key} keyName={text} name={name} />}>
                  {text}
                  {row && !row.works && <span className="text-muted-foreground"> (doesn&apos;t work now)</span>}
                </Line>
              );
            })}
          </People>
        </div>
      )}
    </li>
  );
}

function People({ title, none, action, children }: { title: string; none: string; action: ReactNode; children: ReactNode[] }) {
  return (
    <div className="grid min-w-0 content-start gap-2">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-medium">{title}</h4>
        {action}
      </div>
      {children.length > 0 ? <ul className="grid gap-1 text-sm">{children}</ul> : <p className="text-sm text-muted-foreground">{none}</p>}
    </div>
  );
}
const Line = ({ action, children }: { action: ReactNode; children: ReactNode }) => (
  <li className="flex items-center justify-between gap-2">
    <span className="min-w-0 break-words">{children}</span>
    {action}
  </li>
);
