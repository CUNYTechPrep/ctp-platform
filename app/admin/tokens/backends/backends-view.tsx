import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/ctp/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Owner, Partner } from "@/lib/ai/backend-owners";
import { backendName, fitInWords, fitOf, USE_NAMES, USE_ORDER, useInText, type Backend, type Backends } from "@/lib/ai/backends";
import { dayInUtc } from "@/lib/ai/code-use";
import { limitAmount } from "@/lib/ai/limit-names";
import { keyText, type KeyRow } from "@/lib/ai/router-key-rows";

import { EditBackend } from "./edit-backend";
import { GiveKey, TakeKeyOff } from "./key-account";
import { AddOwner, TakeOwnerOff } from "./owners";
import { EditUses } from "./edit-uses";

type Props = { keys: KeyRow[]; owners: Owner[]; partners: Partner[]; /** The router's id of the platform's own key, when staff picked it. */ platformKey: string | null };

const WHY = {
  off: "The accounts aren't set up here yet. They need a token of the classroom router, and a router that has them. Everything else works as before.",
  unavailable: "The classroom router didn't answer, so the accounts aren't available. Their limits still hold. Try again in a minute.",
};

/** Where the money for the models goes: each account, how much it has, and what uses it. */
export function BackendsView({ backends: use, ...rest }: Props & { backends: Backends }) {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Model accounts"
        description="Where the money for Claude and the other models comes from, how much there is each month, and what uses it."
        actions={
          <Button asChild variant="outline">
            <Link href="/admin/tokens">Back to tokens</Link>
          </Button>
        }
      />
      {use.state === "ok" ? <Accounts {...rest} backends={use.backends} uses={use.uses} /> : <p className="max-w-prose text-muted-foreground">{WHY[use.state]}</p>}
    </div>
  );
}

/** The account that a key has of its own, or null. */
const accountOf = (backends: Backend[], key: string | null) => (key && backends.find(({ account }) => account?.keys.includes(key))) || null;

function Accounts({ backends, uses, keys, owners, partners, platformKey }: Props & { backends: Backend[]; uses: Extract<Backends, { state: "ok" }>["uses"] }) {
  const named = (id: string) => backendName(backends.find((backend) => backend.id === id) ?? { id });
  const own = accountOf(backends, platformKey);
  const platform = keys.find(({ id }) => id === platformKey);
  return (
    <>
      <section aria-labelledby="account-uses" className="grid min-w-0 gap-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 id="account-uses" className="font-heading text-xl font-semibold">What uses which account</h2>
            <p className="max-w-prose text-muted-foreground">These are for every key that has no account of its own.</p>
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
      </section>
      <section aria-labelledby="accounts" className="grid min-w-0 gap-4">
        <div>
          <h2 id="accounts" className="font-heading text-xl font-semibold">Accounts</h2>
          <p className="max-w-prose text-muted-foreground">Months are in UTC. The use is what the classroom router counted, so a bill can be a little different.</p>
        </div>
        <ul className="grid min-w-0 gap-4">
          {backends.map((backend) => (
            <AccountCard key={backend.id} backend={backend} backends={backends} keys={keys} owners={owners.filter((owner) => owner.backend === backend.id)} partners={partners} platformKey={platformKey} />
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

function AccountCard({ backend, backends, keys, owners, partners, platformKey }: { backend: Backend; backends: Backend[]; keys: KeyRow[]; owners: Owner[]; partners: Partner[]; platformKey: string | null }) {
  const { id, unit, ready, uses, limit, ownerLimit, holds, used, runsOut, account, keysTotal, withFailover, warn } = backend;
  const name = backendName(backend);
  const heading = `account-${id.replace(":", "-")}`;
  const amount = (value: number | null) => (value === null ? "None" : limitAmount(value, unit));
  const fit = fitOf(backend);
  const both = limit !== null && ownerLimit !== null;
  const held = (value: number | null) => (both && value === holds ? "This one holds" : undefined);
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
            {account?.partner && <Badge variant="secondary">An EPL partner pays</Badge>}
          </div>
        </div>
        <EditBackend backend={backend} others={backends.filter((other) => other.account && !other.account.partner && other.ready && other.id !== id)} />
      </div>
      {fit && (
        <p className="flex items-start gap-2 text-sm font-medium">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" /> {fitInWords(fit)}
        </p>
      )}
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Fact name="Used this month" more={runsOut ? (holds !== null && used >= holds ? "That's all of it" : `Runs out around ${dayInUtc(new Date(runsOut))} at this pace`) : undefined}>{limitAmount(used, unit)}</Fact>
        <Fact name="CTP's limit a month" more={held(limit)}>{amount(limit)}</Fact>
        {(account?.partner || ownerLimit !== null) && <Fact name="The owner's limit a month" more={held(ownerLimit)}>{amount(ownerLimit)}</Fact>}
        <Fact name="What all keys could use" more={holds === null ? undefined : `Warns from ${warn}%`}>{keysTotal === null ? "No end" : `${limitAmount(keysTotal, unit)} a month`}</Fact>
        {account && !account.partner && (
          <Fact name="When it's full" more={failover && (account.failoverMax !== null ? `Up to ${amount(account.failoverMax)} a month` : "Without a limit for that")}>
            {failover ? `Goes on with ${backendName(failover)}` : "It stops"}
          </Fact>
        )}
      </dl>
      {withFailover !== null && withFailover !== holds && <p className="text-sm text-muted-foreground">With the failover it has {amount(withFailover)} a month.</p>}
      <p className="text-sm">{uses.length > 0 ? `It's the usual account for ${new Intl.ListFormat("en", { type: "conjunction" }).format(USE_ORDER.filter((use) => uses.includes(use)).map(useInText))}.` : account ? "Only keys that staff gave this account use it." : `${id === "elevenlabs" ? "Speech uses" : "The models that aren't Claude use"} it.`}</p>
      {account && (
        <div className="grid min-w-0 gap-6 border-t border-border pt-4 md:grid-cols-2">
          <People title={`Keys with this account${account.keys.length > 0 ? ` (${account.keys.length})` : ""}`} none="No key has it as its own." action={ready && <GiveKey backend={id} name={name} keys={keys.filter((key) => key.works && !account.keys.includes(key.id) && !(account.partner && key.id === platformKey))} />}>
            {account.keys.map((key) => {
              const row = keys.find((one) => one.id === key);
              const text = row ? keyText(row) : `Key ${key}`;
              return (
                <Line key={key} action={<TakeKeyOff routerId={key} keyName={text} name={name} />}>
                  {text}
                  {row && !row.works && <span className="text-muted-foreground"> (doesn&apos;t work now)</span>}
                </Line>
              );
            })}
          </People>
          {account.partner && (
            <People title="Owners" none="Nobody yet, so no partner can see this account." action={<AddOwner backend={id} name={name} partners={partners.filter((partner) => !owners.some((owner) => owner.id === partner.id))} />}>
              {owners.map((owner) => (
                <Line key={owner.id} action={<TakeOwnerOff backend={id} userId={owner.id} who={owner.name} name={name} />}>
                  {owner.name}
                  {!owner.active && <span className="block text-muted-foreground">Their account is suspended, so they can&apos;t open it</span>}
                </Line>
              ))}
            </People>
          )}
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
